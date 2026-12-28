import {
  InteractionResponseFlags,
  InteractionResponseType,
  InteractionType,
  verifyKey,
} from 'discord-interactions';
import { listEntryDateSummaries, type EntryDateCursor, type EntryDatePage } from './entry-storage';
import type { DiaryChannel } from './entry-display';
import { captureRecord, retryRecord, type RetryTarget } from './record-capture';
import { isCalendarDate, maxRecordLength, validateRecordInput } from './record-input';
import { entryLinks, readEntryPage, type EntryCursor } from './entry-storage';
import { designatedDiaryReaderId } from './diary-reader';

// 驗證請求與限制使用者所需的設定；ID 使用字串以保留精度。
type DiscordSettings = {
  DISCORD_PUBLIC_KEY: string;
  DISCORD_APPLICATION_ID: string;
  DISCORD_OWNER_ID: string;
  DISCORD_GUILD_ID: string;
};

// 環境可能缺少設定，因此收到請求後仍須檢查。
export type DiscordBindings = Partial<DiscordSettings> & {
  DB?: D1Database;
  DISCORD_DIARY_CHANNEL_ID?: string;
  DISCORD_DIARY_READER_ID?: string;
  DISCORD_BOT_TOKEN?: string;
};
type VerifiedBindings = DiscordBindings & DiscordSettings;

type DiscordResponse =
  | { type: InteractionResponseType.PONG }
  | ReturnType<typeof recordForm>
  | {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE;
    data: {
      content: string;
      flags: InteractionResponseFlags.EPHEMERAL;
      embeds?: { description: string }[];
      allowed_mentions?: { parse: [] };
      components?: MessageComponentRow[];
    };
  }
  | {
    type: InteractionResponseType.UPDATE_MESSAGE;
    data: { content: string; embeds?: { description: string }[]; allowed_mentions: { parse: [] }; components: MessageComponentRow[] };
  };

// 成功交回 Discord 回覆內容，失敗交回 HTTP 狀態與通用訊息。
type InteractionResult =
  | { status: 200; response: DiscordResponse }
  | { status: 202; capture: () => Promise<void> }
  | { status: 400 | 401 | 503; message: string };

type CommandData = { name: string; type: number; options?: unknown };
type MessageComponentButton = { type: 2; style: 1; label: string; custom_id: string };
type DateSelect = { type: 3; custom_id: string; placeholder: string; options: { label: string; value: string }[] };
type MessageComponentRow = { type: 1; components: MessageComponentButton[] | [DateSelect] };

const invalidInteraction = { status: 400, message: 'Invalid interaction' } as const;
const recordModalPrefix = 'record:';
const contentField = 'content';
const dateField = 'date';
const discordEpochMs = 1_420_070_400_000n;
const maxSnowflake = (1n << 64n) - 1n;

function recordForm(submissionId: string) {
  return {
    type: InteractionResponseType.MODAL as const,
    data: {
      custom_id: `${recordModalPrefix}${submissionId}`,
      title: '記錄日記',
      components: [
        {
          type: 18, // Label
          label: '日記內容',
          component: { type: 4, custom_id: contentField, style: 2, required: true, max_length: maxRecordLength },
        },
        {
          type: 18,
          label: '歸屬日期（選填）',
          component: {
            type: 4, custom_id: dateField, style: 1, required: false, max_length: 10, placeholder: 'YYYY-MM-DD',
          },
        },
      ],
    },
  };
}

// 確認是一般物件，才能安全讀取外部 JSON 的欄位。
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSnowflake(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value);
}

function snowflakeTime(id: string): Date | null {
  const snowflake = BigInt(id);
  if (snowflake > maxSnowflake) return null;
  return new Date(Number((snowflake >> 22n) + discordEpochMs));
}

function readRecordForm(data: unknown) {
  if (
    !isRecord(data) || typeof data.custom_id !== 'string'
    || !data.custom_id.startsWith(recordModalPrefix) || !Array.isArray(data.components)
  ) {
    return null;
  }

  const submissionId = data.custom_id.slice(recordModalPrefix.length);
  if (!isSnowflake(submissionId)) return null;

  let originalContent: string | undefined;
  let date: string | undefined;
  for (const label of data.components as unknown[]) {
    if (!isRecord(label) || label.type !== 18 || !isRecord(label.component) || label.component.type !== 4) {
      return null;
    }

    const input = label.component;
    if (input.custom_id === contentField && originalContent === undefined && typeof input.value === 'string') {
      originalContent = input.value;
    } else if (
      input.custom_id === dateField && date === undefined
      && (input.value === undefined || typeof input.value === 'string')
    ) {
      date = input.value ?? '';
    } else {
      return null;
    }
  }

  return originalContent === undefined ? null : { submissionId, originalContent, date: date ?? '' };
}

// 公開金鑰須為 32 bytes 的 hex，三個 ID 須為正整數字串。
function hasRequiredSettings(bindings: DiscordBindings): bindings is VerifiedBindings {
  const publicKey = bindings.DISCORD_PUBLIC_KEY;
  const ids = [
    bindings.DISCORD_APPLICATION_ID,
    bindings.DISCORD_OWNER_ID,
    bindings.DISCORD_GUILD_ID,
  ];

  return (
    typeof publicKey === 'string' && /^[a-f\d]{64}$/i.test(publicKey) &&
    ids.every((id) => typeof id === 'string' && /^[1-9]\d*$/.test(id))
  );
}

// 先檢查指令資料格式，再決定是否支援該指令。
function isCommandData(value: unknown): value is CommandData {
  return isRecord(value) &&
    typeof value.name === 'string' && value.name.trim().length > 0 &&
    typeof value.type === 'number' && Number.isInteger(value.type) && value.type > 0;
}

// 只採信已驗證請求的伺服器與操作者 ID，不依賴名稱或管理員權限。
function isOwner(interaction: Record<string, unknown>, settings: DiscordSettings): boolean {
  const member = interaction.member;
  return interaction.guild_id === settings.DISCORD_GUILD_ID && isRecord(member) &&
    isRecord(member.user) && member.user.id === settings.DISCORD_OWNER_ID;
}

// 統一加上 EPHEMERAL，讓文字回覆只對操作者可見。
function privateMessage(
  content: string,
  suppressMentions = false,
  components?: MessageComponentRow[],
): DiscordResponse {
  return {
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: {
      content,
      flags: InteractionResponseFlags.EPHEMERAL,
      ...(suppressMentions ? { allowed_mentions: { parse: [] as [] } } : {}),
      ...(components === undefined ? {} : { components }),
    },
  };
}

function updatePrivateMessage(content: string, components: MessageComponentRow[] = []): DiscordResponse {
  return {
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: { content, components, allowed_mentions: { parse: [] } },
  };
}

function commandResponse(data: CommandData): DiscordResponse {
  // 指令類型 1 是 slash command；其他類型即使同名也不執行。
  return privateMessage(data.type === 1 && data.name === 'ping' ? 'Pong!' : '不支援此指令');
}

function diaryChannel(bindings: VerifiedBindings): DiaryChannel | null {
  const channelId = bindings.DISCORD_DIARY_CHANNEL_ID;
  const readerId = bindings.DISCORD_DIARY_READER_ID;
  const botToken = bindings.DISCORD_BOT_TOKEN;
  return isSnowflake(channelId) && readerId === designatedDiaryReaderId
    && readerId !== bindings.DISCORD_OWNER_ID && readerId !== bindings.DISCORD_APPLICATION_ID
    && typeof botToken === 'string' && /^\S+$/.test(botToken)
    ? { guildId: bindings.DISCORD_GUILD_ID, ownerId: bindings.DISCORD_OWNER_ID, readerId, channelId, botToken }
    : null;
}

function scope(bindings: VerifiedBindings) {
  return {
    applicationId: bindings.DISCORD_APPLICATION_ID,
    guildId: bindings.DISCORD_GUILD_ID,
    ownerId: bindings.DISCORD_OWNER_ID,
  };
}

function dayIndexContent(page: EntryDatePage): string {
  return [
    '最近的日記日期',
    ...page.dates.flatMap(({ entryDate, entryCount, snippet }) => [
      `${entryDate}（${entryCount} 筆）`,
      snippet,
    ]),
  ].join('\n');
}

function dayIndexComponents(page: EntryDatePage): MessageComponentRow[] {
  const first = page.dates[0];
  const last = page.dates.at(-1);
  const buttons: MessageComponentButton[] = [];
  if (page.hasNewer && first) {
    buttons.push({
      type: 2,
      style: 1,
      label: '較新日期',
      custom_id: `browse:newer:${first.entryDate}`,
    });
  }
  if (page.hasOlder && last) {
    buttons.push({
      type: 2,
      style: 1,
      label: '較舊日期',
      custom_id: `browse:older:${last.entryDate}`,
    });
  }
  const rows: MessageComponentRow[] = [];
  if (first) {
    rows.push({ type: 1, components: [{
      type: 3, custom_id: 'browse:open', placeholder: '選擇要開啟的日期',
      options: page.dates.map(({ entryDate }) => ({ label: entryDate, value: entryDate })),
    }] });
  }
  if (buttons.length) rows.push({ type: 1, components: buttons });
  return rows;
}

function dayIndexResponse(page: EntryDatePage, update = false): DiscordResponse {
  const content = dayIndexContent(page);
  const components = dayIndexComponents(page);
  return update
    ? updatePrivateMessage(content, components)
    : privateMessage(content, true, components);
}

async function listDays(
  bindings: VerifiedBindings,
  cursor?: EntryDateCursor,
  update = false,
): Promise<DiscordResponse> {
  const db = bindings.DB;
  if (db === undefined) {
    const message = '日記日期瀏覽尚未設定資料庫，請確認目前環境後再試。';
    return update ? updatePrivateMessage(message) : privateMessage(message, true);
  }

  try {
    const page = await listEntryDateSummaries(db, scope(bindings), cursor);
    if (page.dates.length === 0) {
      const message = '目前沒有可瀏覽的日期。';
      return update ? updatePrivateMessage(message) : privateMessage(message, true);
    }
    return dayIndexResponse(page, update);
  } catch {
    const message = '目前無法讀取日記日期，請稍後再試。';
    return update ? updatePrivateMessage(message) : privateMessage(message, true);
  }
}

async function readDiary(bindings: VerifiedBindings, date: unknown, cursor?: EntryCursor): Promise<DiscordResponse> {
  if (typeof date !== 'string' || !isCalendarDate(date)) {
    return privateMessage('請輸入有效日期 YYYY-MM-DD。', true);
  }
  if (!bindings.DB) return privateMessage('日記資料庫尚未設定。', true);
  try {
    const entry = await readEntryPage(bindings.DB, scope(bindings), date, cursor);
    if (!entry) return privateMessage('這一天查無日記。', true);
    const links = await entryLinks(bindings.DB, entry.id, bindings.DISCORD_GUILD_ID);
    const time = new Intl.DateTimeFormat('sv-SE', {
      dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Taipei',
    }).format(new Date(entry.createdAt));
    const content = ['日記日期 ' + date + '（' + entry.rank + '/' + entry.total + '）', '台北記錄時間 ' + time,
      ...links.map((url, index) => '[頻道訊息 ' + (index + 1) + '](' + url + ')'),
    ].join('\n');
    const buttons: MessageComponentButton[] = [];
    if (entry.rank > 1) {
      buttons.push({ type: 2, style: 1, label: '較新一篇', custom_id: `read:newer:${date}:${entry.id}` });
    }
    if (entry.rank < entry.total) {
      buttons.push({ type: 2, style: 1, label: '較舊一篇', custom_id: `read:older:${date}:${entry.id}` });
    }
    const rows: MessageComponentRow[] = buttons.length ? [{ type: 1, components: buttons }] : [];
    const response = cursor ? updatePrivateMessage(content, rows) : privateMessage(content, true, rows);
    if (response.type === InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE ||
        response.type === InteractionResponseType.UPDATE_MESSAGE) {
      response.data.embeds = [{ description: entry.originalContent }];
    }
    return response;
  } catch {
    return privateMessage('目前無法讀取日記，請稍後再試。', true);
  }
}

function readDaysPageTarget(data: unknown): EntryDateCursor | null {
  if (!isRecord(data) || data.component_type !== 2 || typeof data.custom_id !== 'string') return null;
  const parts = /^browse:(older|newer):(\d{4}-\d{2}-\d{2})$/.exec(data.custom_id);
  const direction = parts?.[1];
  const entryDate = parts?.[2];
  if ((direction === 'older' || direction === 'newer') && entryDate) return { direction, entryDate };
  return null;
}

async function handleDaysPage(
  interaction: Record<string, unknown>,
  bindings: VerifiedBindings,
  cursor: EntryDateCursor,
): Promise<InteractionResult> {
  if (!isOwner(interaction, bindings)) {
    return { status: 200, response: privateMessage('無法使用此指令') };
  }
  return { status: 200, response: await listDays(bindings, cursor, true) };
}

function readRetryTarget(data: unknown): RetryTarget | null {
  if (!isRecord(data) || data.component_type !== 2 || typeof data.custom_id !== 'string') return null;
  const parts = /^retry:(entry|submission):([^:]+)$/.exec(data.custom_id);
  const kind = parts?.[1];
  const id = parts?.[2];
  if (kind === 'entry' && id && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(id)) return { kind, id };
  if (kind === 'submission' && isSnowflake(id)) return { kind, id };
  return null;
}

function handleRetry(interaction: Record<string, unknown>, bindings: VerifiedBindings): InteractionResult {
  const target = readRetryTarget(interaction.data);
  const { id, token } = interaction;
  if (!target || !isSnowflake(id) || typeof token !== 'string' || token.length === 0) return invalidInteraction;
  if (!isOwner(interaction, bindings)) {
    return { status: 200, response: privateMessage('無法使用此指令') };
  }
  const db = bindings.DB;
  const channel = diaryChannel(bindings);
  if (!db || !channel) {
    return { status: 200, response: privateMessage('無法重試顯示，請確認目前環境的日記資料庫、頻道、閱讀者與 Bot 設定後再試。') };
  }
  return { status: 202, capture: () => retryRecord(db, scope(bindings), target, { id, token }, channel) };
}

async function handleComponent(
  interaction: Record<string, unknown>,
  bindings: VerifiedBindings,
): Promise<InteractionResult> {
  if (readRetryTarget(interaction.data) !== null) {
    return handleRetry(interaction, bindings);
  }
  const data = interaction.data;
  if (isRecord(data) && typeof data.custom_id === 'string') {
    const target = /^read:(older|newer):(\d{4}-\d{2}-\d{2}):([\da-f-]{36})$/.exec(data.custom_id);
    if (target || data.custom_id === 'browse:open') {
      if (!isOwner(interaction, bindings)) {
        return { status: 200, response: privateMessage('無法使用此指令') };
      }
      if (target && data.component_type === 2) {
        const direction = target[1] === 'older' ? 'older' : 'newer';
        return { status: 200, response: await readDiary(bindings, target[2], { direction, id: target[3]! }) };
      }
      if (!target && data.component_type === 3 && Array.isArray(data.values) && data.values.length === 1) {
        return { status: 200, response: await readDiary(bindings, data.values[0]) };
      }
      return invalidInteraction;
    }
  }
  const cursor = readDaysPageTarget(interaction.data);
  if (cursor !== null) {
    return handleDaysPage(interaction, bindings, cursor);
  }
  return invalidInteraction;
}

function handleRecordSubmission(
  interaction: Record<string, unknown>,
  bindings: VerifiedBindings,
  receivedAt: Date,
): InteractionResult {
  const form = readRecordForm(interaction.data);
  const token = interaction.token;
  if (form === null || typeof token !== 'string' || token.length === 0) {
    return invalidInteraction;
  }

  if (!isOwner(interaction, bindings)) {
    return { status: 200, response: privateMessage('無法使用此指令') };
  }

  // 互動 ID 記載本次送出時間，表單 custom_id 內的 ID 則用於辨識重送。
  const interactionId = interaction.id;
  if (!isSnowflake(interactionId)) return invalidInteraction;
  const submittedAt = snowflakeTime(interactionId);
  if (submittedAt === null) return invalidInteraction;

  const input = validateRecordInput(form.originalContent, form.date, submittedAt);
  if (!input.ok) {
    return { status: 200, response: privateMessage(input.message) };
  }

  const db = bindings.DB;
  if (db === undefined) {
    const message = '日記未保存，資料庫尚未設定，請完成設定後重新送出。';
    return { status: 200, response: privateMessage(message) };
  }
  const channel = diaryChannel(bindings);
  if (!channel) {
    return { status: 200, response: privateMessage('日記未保存，請確認日記頻道、閱讀者與 Bot 設定後再送出。') };
  }

  const submission = {
    ...scope(bindings),
    submissionId: form.submissionId,
    originalContent: input.originalContent,
    requestedDate: input.requestedDate,
    entryDate: input.entryDate,
    createdAt: receivedAt.toISOString(),
  };
  return {
    status: 202,
    capture: () => captureRecord(db, submission, { id: interactionId, token }, channel),
  };
}

// 處理順序：設定 → 簽章 → 內容 → 授權 → 指令回覆。
export async function receiveDiscordInteraction(
  request: Request,
  bindings: DiscordBindings,
): Promise<InteractionResult> {
  const receivedAt = new Date();
  if (!hasRequiredSettings(bindings)) {
    return { status: 503, message: 'Service unavailable' };
  }

  const signature = request.headers.get('x-signature-ed25519');
  const timestamp = request.headers.get('x-signature-timestamp');
  if (!signature || !/^[a-f\d]{128}$/i.test(signature) || !timestamp) {
    return { status: 401, message: 'Invalid request signature' };
  }

  // 必須驗證原始位元組；先解析再序列化可能改變簽章涵蓋的內容。
  const body = await request.arrayBuffer();
  if (!(await verifyKey(body, signature, timestamp, bindings.DISCORD_PUBLIC_KEY))) {
    return { status: 401, message: 'Invalid request signature' };
  }

  // 簽章通過後才解析；格式錯誤的 UTF-8 或 JSON 都回傳 400。
  let interaction: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(body);
    interaction = JSON.parse(text);
  } catch {
    return invalidInteraction;
  }

  // 簽章有效仍須確認請求屬於目前的應用程式。
  if (!isRecord(interaction) || interaction.application_id !== bindings.DISCORD_APPLICATION_ID) {
    return invalidInteraction;
  }

  // Discord 驗證入口的 PING 沒有操作者資訊，須先於指令授權處理。
  if (interaction.type === InteractionType.PING) {
    return { status: 200, response: { type: InteractionResponseType.PONG } };
  }

  if (interaction.type === InteractionType.MODAL_SUBMIT) {
    return handleRecordSubmission(interaction, bindings, receivedAt);
  }
  if (interaction.type === InteractionType.MESSAGE_COMPONENT) {
    return handleComponent(interaction, bindings);
  }

  if (
    interaction.type !== InteractionType.APPLICATION_COMMAND || !isCommandData(interaction.data)
  ) {
    return invalidInteraction;
  }

  // 200 表示成功回覆互動；訊息內容仍會拒絕未授權的使用者。
  if (!isOwner(interaction, bindings)) {
    return { status: 200, response: privateMessage('無法使用此指令') };
  }

  if (interaction.data.type === 1 && interaction.data.name === 'record') {
    if (!isSnowflake(interaction.id)) {
      return invalidInteraction;
    }
    if (bindings.DB === undefined) {
      const message = '日記功能尚未設定資料庫，請完成設定後再執行 /record。';
      return { status: 200, response: privateMessage(message) };
    }
    if (!diaryChannel(bindings)) {
      return { status: 200, response: privateMessage('日記功能尚未設定，請確認日記頻道、閱讀者與 Bot 設定後再執行 /record。') };
    }
    return { status: 200, response: recordForm(interaction.id) };
  }

  if (interaction.data.type === 1 && interaction.data.name === 'read') {
    const options = interaction.data.options;
    const option = Array.isArray(options) && options.length === 1 ? options[0] : undefined;
    const date = isRecord(option) && option.name === 'date' && option.type === 3 ? option.value : undefined;
    return { status: 200, response: await readDiary(bindings, date) };
  }

  if (interaction.data.type === 1 && interaction.data.name === 'browse') {
    return { status: 200, response: await listDays(bindings) };
  }

  return { status: 200, response: commandResponse(interaction.data) };
}
