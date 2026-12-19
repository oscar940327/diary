import { InteractionResponseFlags, InteractionResponseType } from 'discord-interactions';
import { version } from '../package.json';
import { EntryInsertError, findEntryById, findEntryBySubmission, isDailyQuotaError, saveEntry, type Entry, type EntryScope, type EntrySubmission } from './entry-storage';
import { publishEntry } from './publish-entry';
import type { DiaryChannel, DisplayFailure } from './entry-display';

const acknowledgmentDeadlineMs = 2_000;
const saveDeadlineMs = 12_000;
const workDeadlineMs = 24_000; // 加上私人結果的 4 秒，仍低於 waitUntil 的 30 秒。
const replyDeadlineMs = 4_000;
const temporaryReplyStatuses = new Set([500, 502, 503, 504]);
const discordHeaders = {
  'content-type': 'application/json',
  'user-agent': `DiscordBot (https://github.com/oscar940327/diary, ${version})`,
};

type RecordInteraction = { id: string; token: string };
type PrivateReply = { content: string; retry?: string };
type AcknowledgmentResult =
  | { ok: true }
  | {
    ok: false;
    reason: 'http' | 'timeout' | 'network' | 'unexpected';
    elapsedMs: number;
    httpStatus?: number;
    discordCode?: number;
  };
export type RetryTarget = { kind: 'entry' | 'submission'; id: string };

export async function captureRecord(
  db: D1Database,
  submission: EntrySubmission,
  interaction: RecordInteraction,
  target: DiaryChannel,
): Promise<void> {
  return runRecordOperation(submission.applicationId, interaction, async signal => {
    let result: Awaited<ReturnType<typeof saveEntry>>;
    const saveDeadline = new AbortController();
    // 停止等待不會取消 D1 寫入。用同一提交識別查證，避免要求重新新增。
    const timeout = setTimeout(() => saveDeadline.abort(), saveDeadlineMs);
    try {
      result = await beforeAbort(
        saveEntry(db, submission), AbortSignal.any([signal, saveDeadline.signal]),
      );
    } catch (error) {
      return saveFailureReply(error, submission.submissionId);
    } finally {
      clearTimeout(timeout);
    }
    if (result.status === 'conflict') {
      return { content: '日記未保存，這次提交已有不同的內容或日期，請重新開啟表單。' };
    }
    return displaySavedEntry(db, result.entry, target, signal);
  });
}

export async function retryRecord(
  db: D1Database, scope: EntryScope, selected: RetryTarget, interaction: RecordInteraction, target: DiaryChannel,
): Promise<void> {
  return runRecordOperation(scope.applicationId, interaction, async signal => {
    const retry = `retry:${selected.kind}:${selected.id}`;
    let entry: Entry | null;
    try {
      entry = await beforeAbort(selected.kind === 'entry'
        ? findEntryById(db, scope, selected.id)
        : findEntryBySubmission(db, { ...scope, submissionId: selected.id }), signal);
    } catch (error) {
      const content = selected.kind === 'entry'
        ? isDailyQuotaError(error)
          ? '日記已保存，但資料庫每日額度已用完，請在額度重置後重試顯示。'
          : '日記已保存，但暫時無法讀取紀錄，請稍後重試顯示。'
        : unconfirmedSaveMessage(error);
      return { content, retry };
    }
    if (!entry) {
      return {
        content: selected.kind === 'submission'
          ? '目前找不到這次提交的日記，請保留原文、確認尚未保存後再重新填寫。'
          : '目前找不到可重試的日記，請確認紀錄後再操作。',
      };
    }
    return displaySavedEntry(db, entry, target, signal);
  });
}

async function displaySavedEntry(db: D1Database, entry: Entry, target: DiaryChannel, signal: AbortSignal): Promise<PrivateReply> {
  const retry = `retry:entry:${entry.id}`;
  try {
    signal.throwIfAborted();
    const result = await beforeAbort(publishEntry(db, entry, target, signal), signal);
    if (result.status === 'sent') return { content: '日記已保存並已顯示。' };
    if (result.status === 'busy') return { content: '日記已保存，正在處理顯示，請稍後確認結果。', retry };
    return { content: displayFailureMessage(result.reason, result.uncertain === true), retry };
  } catch {
    console.error('RECORD_DISPLAY_PROGRESS_UNAVAILABLE');
    return { content: displayFailureMessage(signal.aborted ? 'timeout' : 'unknown', true), retry };
  }
}

function displayFailureMessage(reason: DisplayFailure, uncertain: boolean): string {
  if (reason === 'uncertain') {
    return '日記已保存，但部分訊息可能已送達，請先查看日記頻道再決定是否重試顯示。';
  }
  const [detail, nextStep] = {
    permission: ['機器人沒有頻道發言權限', '開啟權限後重試顯示'],
    channel: ['無法存取設定的日記頻道', '確認頻道與 Bot 權限後重試顯示'],
    privacy: ['無法確認日記頻道僅你、指定閱讀者與此 Bot 可讀', '確認頻道只授權你、指定閱讀者與此 Bot，且沒有其他管理員角色後重試顯示'],
    'rate-limit': ['Discord 暫時限制發送', '稍後重試顯示'],
    unknown: ['顯示失敗且原因暫不明', '稍後重試顯示'],
    timeout: ['顯示作業逾時', '稍後重試顯示'],
  }[reason] as [string, string];
  const advisory = uncertain ? '，部分訊息可能已送達，請先查看日記頻道，再' : '，請';
  return `日記已保存，但${detail}${advisory}${nextStep}。`;
}

async function beforeAbort<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  const abort = Promise.withResolvers<never>();
  const onAbort = () => abort.reject(signal.reason);
  signal.addEventListener('abort', onAbort, { once: true });
  if (signal.aborted) onAbort();
  try {
    return await Promise.race([operation, abort.promise]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

async function runRecordOperation(
  applicationId: string, interaction: RecordInteraction, operation: (signal: AbortSignal) => Promise<PrivateReply>,
): Promise<void> {
  const signal = AbortSignal.timeout(workDeadlineMs);
  const token = encodeURIComponent(interaction.token);
  const replyUrl = `https://discord.com/api/v10/webhooks/${applicationId}/${token}/messages/@original`;
  const acknowledgment = await acknowledgeRecord(interaction.id, token);
  if (!acknowledgment.ok) {
    console.error('RECORD_ACKNOWLEDGMENT_FAILED');
    console.log('RECORD_ACKNOWLEDGMENT_DIAGNOSTIC', acknowledgment);
    return;
  }

  try {
    const reply = await operation(signal);
    if (!(await updatePrivateReply(replyUrl, reply))) console.error('RECORD_REPLY_UPDATE_FAILED');
  } catch {
    console.error('RECORD_REPLY_UPDATE_FAILED');
  }
}

async function updatePrivateReply(replyUrl: string, reply: PrivateReply): Promise<boolean> {
  // 等待和重試都共用同一個期限，且只更新原本的私人回覆。
  const deadline = performance.now() + replyDeadlineMs;
  const signal = AbortSignal.timeout(replyDeadlineMs);
  const request: RequestInit = {
    method: 'PATCH',
    headers: discordHeaders,
    body: JSON.stringify({
      content: reply.content, allowed_mentions: { parse: [] },
      ...(reply.retry === undefined ? {} : {
        components: [{ type: 1, components: [{ type: 2, style: 2, label: '重試顯示', custom_id: reply.retry }] }],
      }),
    }),
    redirect: 'error',
    signal,
  };
  let backoffMs = 200;
  for (;;) {
    signal.throwIfAborted();
    let response: Response | undefined;
    try {
      response = await fetch(replyUrl, request);
    } catch (error) {
      if (!(error instanceof TypeError) || signal.aborted) throw error;
    }

    if (response?.ok) return true;
    let waitMs = backoffMs;
    if (response?.status === 429) {
      const retryAfterMs = await readRetryAfterMs(response);
      if (retryAfterMs === null) return false;
      waitMs = Math.max(backoffMs, retryAfterMs);
    } else if (response && !temporaryReplyStatuses.has(response.status)) {
      return false;
    }

    if (waitMs >= deadline - performance.now()) return false;
    await scheduler.wait(waitMs, { signal });
    backoffMs = Math.min(backoffMs * 2, 1_000);
  }
}

async function readRetryAfterMs(response: Response): Promise<number | null> {
  const header = response.headers.get('retry-after')?.trim();
  if (header && /^\d+(?:\.\d+)?$/.test(header)) {
    return Math.ceil(Number(header) * 1_000);
  }
  const details = await response.json<{ retry_after?: unknown }>();
  const seconds = details?.retry_after;
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0
    ? Math.ceil(seconds * 1_000)
    : null;
}

async function acknowledgeRecord(interactionId: string, encodedToken: string): Promise<AcknowledgmentResult> {
  const startedAt = performance.now();
  const signal = AbortSignal.timeout(acknowledgmentDeadlineMs);
  try {
    const response = await fetch(`https://discord.com/api/v10/interactions/${interactionId}/${encodedToken}/callback`, {
      method: 'POST',
      headers: discordHeaders,
      body: JSON.stringify({
        type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
        data: { flags: InteractionResponseFlags.EPHEMERAL },
      }),
      redirect: 'error',
      signal,
    });
    // Discord 只接受一次初始確認；只有取得 204 的工作可更新這個 token 的結果。
    // 40060 或結果不明都停止，不能憑 LOADING 快照接手，否則會有兩個回覆寫入者。
    if (response.status === 204) return { ok: true };
    const body = await response.json<{ code?: unknown }>().catch(() => undefined);
    return {
      ok: false,
      reason: 'http',
      elapsedMs: Number((performance.now() - startedAt).toFixed(2)),
      httpStatus: response.status,
      ...(typeof body?.code === 'number' && Number.isSafeInteger(body.code)
        ? { discordCode: body.code }
        : {}),
    };
  } catch (error) {
    return {
      ok: false,
      reason: signal.aborted ? 'timeout' : error instanceof TypeError ? 'network' : 'unexpected',
      elapsedMs: Number((performance.now() - startedAt).toFixed(2)),
      ...safeErrorDiagnostic(error),
    };
  }
}

function safeErrorDiagnostic(error: unknown): { errorName?: string; causeName?: string; causeCode?: string } {
  if (!(error instanceof Error)) return {};
  const fields: { errorName?: string; causeName?: string; causeCode?: string } = {};
  if (/^[A-Za-z]{1,40}$/.test(error.name)) fields.errorName = error.name;

  const cause = error.cause;
  if (cause instanceof Error && /^[A-Za-z]{1,40}$/.test(cause.name)) {
    fields.causeName = cause.name;
  }
  if (typeof cause === 'object' && cause !== null && 'code' in cause) {
    const code = (cause as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code)) fields.causeCode = code;
  }
  return fields;
}

function saveFailureReply(error: unknown, submissionId: string): PrivateReply {
  // 重送時若查不到既有紀錄的結果，仍無法確定這份表單是否已保存。
  if (error instanceof EntryInsertError) {
    if (/^D1_ERROR: no such table: (?:main\.)?entries(?:: SQLITE_ERROR)?$/.test(error.message)) {
      return { content: '日記未保存，資料庫尚未初始化，請套用資料表遷移後重新送出。' };
    }
    if (error.quota === 'daily') {
      return { content: '日記未保存，資料庫每日額度已用完，請保留原文並等額度重置後再送出。' };
    }
    if (error.quota === 'storage') {
      return { content: '日記未保存，資料庫儲存空間已達上限，請保留原文並在釋出空間後再送出。' };
    }
  }
  return { content: unconfirmedSaveMessage(error), retry: `retry:submission:${submissionId}` };
}

function unconfirmedSaveMessage(error: unknown): string {
  return isDailyQuotaError(error)
    ? '日記保存結果未確認，資料庫每日額度已用完，請保留原文並在額度重置後重試顯示以確認本次紀錄。'
    : '日記保存結果未確認，暫時無法查證資料庫狀態，請保留原文並稍後按重試顯示確認本次紀錄。';
}
