import { version } from '../package.json';

export type DiaryChannel = { guildId: string; ownerId: string; readerId: string; channelId: string; botToken: string };
export type DisplayFailure = 'permission' | 'channel' | 'privacy' | 'rate-limit' | 'uncertain' | 'unknown' | 'timeout';
type Failure = { ok: false; reason: DisplayFailure };
const discordApi = 'https://discord.com/api/v10';

export function formatEntryMessages(date: string, original: string): string[] {
  // 紀錄上限為 4,000。至少吃掉半段，段號與總數皆只需一位數。
  const capacity = 2_000 - `${date}（1/1）\n`.length;
  const parts: string[] = [];
  let start = 0;
  while (start < original.length) {
    let end = Math.min(start + capacity, original.length);
    if (end < original.length) {
      const next = original.charCodeAt(end);
      if (next >= 0xDC00 && next <= 0xDFFF) end--;
      const newline = original.lastIndexOf('\n', end - 1);
      if (newline >= start + Math.floor(capacity / 2)) end = newline + 1;
    }
    parts.push(original.slice(start, end));
    start = end;
  }
  return parts.map((part, index) => `${date}（${index + 1}/${parts.length}）\n${part}`);
}

export async function verifyDiaryChannel(
  target: DiaryChannel, signal: AbortSignal,
): Promise<{ ok: true; channel: DiaryChannel } | Failure> {
  try {
    if (!isSnowflake(target.readerId) || target.readerId === target.ownerId) {
      return { ok: false, reason: 'privacy' };
    }
    const response = await channelRequest(target, '', signal);
    if (!response.ok) return failure(response, false);
    const channel = await response.json<{
      id?: unknown; guild_id?: unknown; type?: unknown; permission_overwrites?: unknown;
    }>();
    if (channel?.id !== target.channelId || channel.guild_id !== target.guildId || channel.type !== 0) {
      return { ok: false, reason: 'channel' };
    }
    const overwrites = channel.permission_overwrites;
    if (!Array.isArray(overwrites) || !overwrites.some(overwrite => overwrite?.id === target.guildId
      && overwrite.type === 0 && permissionBits(overwrite.deny) !== null
      && (BigInt(overwrite.deny) & 1024n) !== 0n)) {
      return { ok: false, reason: 'privacy' };
    }
    const identity = await discordRequest(target, '/users/@me', signal);
    if (!identity.ok) return failure(identity, false);
    const bot = await identity.json<{ id?: unknown; bot?: unknown }>();
    if (!isSnowflake(bot?.id) || bot.bot !== true
      || bot.id === target.ownerId || bot.id === target.readerId) return { ok: false, reason: 'privacy' };
    // 管理員與伺服器擁有者可繞過頻道覆寫。保守拒絕所有管理員角色，
    // 包含未指派的角色，避免列舉成員或依賴 privileged intent。
    const guildPath = `/guilds/${encodeURIComponent(target.guildId)}`;
    const [guildResponse, rolesResponse] = await Promise.all([
      discordRequest(target, guildPath, signal), discordRequest(target, `${guildPath}/roles`, signal),
    ]);
    if (!guildResponse.ok) return failure(guildResponse, false);
    if (!rolesResponse.ok) return failure(rolesResponse, false);
    const guild = await guildResponse.json<{ id?: unknown; owner_id?: unknown }>();
    const roles = await rolesResponse.json<unknown>();
    if (guild?.id !== target.guildId || guild.owner_id !== target.ownerId || !Array.isArray(roles)
      || !roles.some(role => role?.id === target.guildId)
      || !roles.every(role => {
        const permissions = permissionBits(role?.permissions);
        return isSnowflake(role?.id)
          && permissions !== null && (permissions & 8n) === 0n;
      }) || new Set(roles.map(role => role.id)).size !== roles.length) return { ok: false, reason: 'privacy' };
    const botRoles = new Set(roles.filter(role => role.managed === true && role.tags?.bot_id === bot.id)
      .map(role => role.id));
    if (!overwrites.some(overwrite => overwrite?.id === target.readerId && overwrite.type === 1
      && permissionBits(overwrite.allow) !== null && (BigInt(overwrite.allow) & 1024n) !== 0n)
      || !overwrites.every(overwrite => {
        if (!overwrite || !isSnowflake(overwrite.id) || (overwrite.type !== 0 && overwrite.type !== 1)) return false;
        const allow = permissionBits(overwrite.allow);
        const deny = permissionBits(overwrite.deny);
        return allow !== null && deny !== null && (allow & deny) === 0n
          && ((allow & 1024n) === 0n || (overwrite.type === 1
            ? [target.ownerId, target.readerId, bot.id].includes(overwrite.id)
            : botRoles.has(overwrite.id)));
      })) return { ok: false, reason: 'privacy' };
    return { ok: true, channel: target };
  } catch {
    return { ok: false, reason: signal.aborted ? 'timeout' : 'unknown' };
  }
}

export async function sendEntryMessage(
  channel: DiaryChannel, content: string, nonce: string, signal: AbortSignal,
): Promise<{ ok: true; messageId: string } | Failure> {
  try {
    const response = await channelRequest(channel, '/messages', signal, JSON.stringify({
      content, nonce, enforce_nonce: true, allowed_mentions: { parse: [] }, flags: 4,
    }));
    if (!response.ok) return failure(response, true);
    const message = await response.json<{ id?: unknown; channel_id?: unknown }>();
    if (message?.channel_id !== channel.channelId || typeof message.id !== 'string' || !/^[1-9]\d{0,19}$/.test(message.id)) {
      return { ok: false, reason: 'uncertain' };
    }
    return { ok: true, messageId: message.id };
  } catch {
    return { ok: false, reason: 'uncertain' };
  }
}

function channelRequest(target: DiaryChannel, path: string, signal: AbortSignal, body?: string): Promise<Response> {
  return discordRequest(target, `/channels/${encodeURIComponent(target.channelId)}${path}`, signal, body);
}

function permissionBits(value: unknown): bigint | null {
  return typeof value === 'string' && /^\d+$/.test(value) ? BigInt(value) : null;
}

function isSnowflake(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value);
}

function discordRequest(target: DiaryChannel, path: string, signal: AbortSignal, body?: string): Promise<Response> {
  signal.throwIfAborted();
  return fetch(`${discordApi}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'content-type': 'application/json',
      'user-agent': `DiscordBot (https://github.com/oscar940327/diary, ${version})`,
      authorization: `Bot ${target.botToken}`,
    },
    ...(body === undefined ? {} : { body }),
    cache: 'no-store',
    redirect: 'error',
    signal,
  });
}

async function failure(response: Response, posting: boolean): Promise<Failure> {
  if (response.status === 429) return { ok: false, reason: 'rate-limit' };
  if (response.status === 403 && posting) {
    const details = await response.json<{ code?: unknown }>().catch(() => null);
    return { ok: false, reason: details?.code === 50013 ? 'permission' : 'channel' };
  }
  if ([401, 403, 404].includes(response.status)) return { ok: false, reason: 'channel' };
  return { ok: false, reason: posting && (response.status >= 500 || response.status === 408) ? 'uncertain' : 'unknown' };
}
