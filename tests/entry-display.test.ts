import { applyD1Migrations, reset } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, expect, it, vi } from 'vitest';
import { formatEntryMessages, sendEntryMessage, verifyDiaryChannel } from '../src/entry-display';
import { saveEntry } from '../src/entry-storage';
import { publishEntry } from '../src/publish-entry';
import { botId, privateChannel, privacyResponse } from './helpers/diary-channel';

const target = { guildId: '123', ownerId: '222', readerId: '777', channelId: '456', botToken: 'fake-bot-token' };

function mockDisplayHttp() {
  const outbound = vi.fn<typeof fetch>();
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, request) => {
    const metadata = privacyResponse(url, target);
    return metadata ? Promise.resolve(metadata) : outbound(url, request);
  });
  return outbound;
}

afterEach(() => vi.restoreAllMocks());

it.each(['短文', 'a'.repeat(1981) + '😀\n' + '日'.repeat(2016)])('分段保留原文並將標示計入單則上限', (original) => {
  const parts = formatEntryMessages('2026-11-25', original);
  expect(parts.map(part => part.slice(part.indexOf('\n') + 1)).join('')).toBe(original);
  for (const [index, part] of parts.entries()) {
    expect(part.startsWith(`2026-11-25（${index + 1}/${parts.length}）\n`)).toBe(true);
    expect(part.length).toBeLessThanOrEqual(2_000);
    expect(part).not.toMatch(/[\uD800-\uDBFF]$|\n[\uDC00-\uDFFF]/u);
  }
});

it('只向核對過的指定頻道發送並抑制通知和預覽', async () => {
  const outbound = mockDisplayHttp()
    .mockResolvedValueOnce(channelResponse())
    .mockResolvedValueOnce(Response.json({ id: '789', channel_id: '456' }));
  const verified = await verifyDiaryChannel(target, AbortSignal.timeout(1_000));
  expect(verified).toMatchObject({ ok: true });
  if (!verified.ok) throw new Error('未核對頻道');
  expect(await sendEntryMessage(verified.channel, '@everyone <@123> https://example.com', 'stable', AbortSignal.timeout(1_000)))
    .toEqual({ ok: true, messageId: '789' });
  expect(outbound.mock.calls.map(call => call[0])).toEqual([
    'https://discord.com/api/v10/channels/456',
    'https://discord.com/api/v10/channels/456/messages',
  ]);
  const request = outbound.mock.calls[1]?.[1];
  expect(new Headers(request?.headers).get('authorization')).toBe('Bot fake-bot-token');
  expect(JSON.parse(String(request?.body))).toEqual({
    content: '@everyone <@123> https://example.com', allowed_mentions: { parse: [] },
    flags: 4, nonce: 'stable', enforce_nonce: true,
  });
});

it('指定閱讀者與對應 Bot 管理角色可閱讀時允許顯示', async () => {
  const channel = privateChannel(target);
  channel.permission_overwrites.push(
    { id: '999', type: 0, allow: '1024', deny: '0' },
  );
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url => {
    if (url === 'https://discord.com/api/v10/channels/456') return Response.json(channel);
    if (url === 'https://discord.com/api/v10/guilds/123/roles') return Response.json([
      { id: '123', permissions: '0' },
      { id: '999', permissions: '3072', managed: true, tags: { bot_id: botId } },
    ]);
    return privacyResponse(url, target) ?? new Response(null, { status: 404 });
  });
  expect(await verifyDiaryChannel(target, AbortSignal.timeout(1_000))).toMatchObject({ ok: true });
});

it.each([
  ['非管理角色', { managed: false, tags: { bot_id: botId } }],
  ['其他 Bot 的管理角色', { managed: true, tags: { bot_id: '999' } }],
  ['缺少 Bot 身分標記', { managed: true, tags: {} }],
])('%s 不能藉角色覆寫閱讀日記', async (_name, role) => {
  const channel = privateChannel(target);
  channel.permission_overwrites.push({ id: '999', type: 0, allow: '1024', deny: '0' });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url => {
    if (url === 'https://discord.com/api/v10/channels/456') return Response.json(channel);
    if (url === 'https://discord.com/api/v10/guilds/123/roles') return Response.json([
      { id: '123', permissions: '0' }, { id: '999', permissions: '3072', ...role },
    ]);
    return privacyResponse(url, target) ?? new Response(null, { status: 404 });
  });
  expect(await verifyDiaryChannel(target, AbortSignal.timeout(1_000))).toEqual({ ok: false, reason: 'privacy' });
});

it('缺少指定閱讀者的成員授權時不顯示', async () => {
  const channel = privateChannel(target);
  channel.permission_overwrites = channel.permission_overwrites.filter(overwrite => overwrite.id !== target.readerId);
  mockDisplayHttp().mockResolvedValueOnce(Response.json(channel));
  expect(await verifyDiaryChannel(target, AbortSignal.timeout(1_000))).toEqual({ ok: false, reason: 'privacy' });
});

it('設定的閱讀者與頻道實際授權帳號不同時不顯示', async () => {
  mockDisplayHttp().mockResolvedValueOnce(channelResponse());
  expect(await verifyDiaryChannel({ ...target, readerId: '999' }, AbortSignal.timeout(1_000)))
    .toEqual({ ok: false, reason: 'privacy' });
});

it.each([{ id: '999', guild_id: '123', type: 0 }, { id: '456', guild_id: '999', type: 0 }, { id: '456', guild_id: '123', type: 11 }])(
  '拒絕與設定不符或不支援的頻道', async (channel) => {
    const outbound = mockDisplayHttp().mockResolvedValueOnce(Response.json(channel));
    expect(await verifyDiaryChannel(target, AbortSignal.timeout(1_000))).toEqual({ ok: false, reason: 'channel' });
    expect(outbound).toHaveBeenCalledTimes(1);
  },
);

it('公開頻道不得通過日記顯示前的隱私檢查', async () => {
  const entry = await makeEntry();
  const outbound = mockDisplayHttp().mockResolvedValue(Response.json({
    id: '456', guild_id: '123', type: 0,
    permission_overwrites: [{ id: '123', type: 0, allow: '1024', deny: '0' }],
  }));
  expect(await publishEntry(env.DB, entry, target, AbortSignal.timeout(2_000)))
    .toMatchObject({ status: 'failed', reason: 'privacy' });
  expect(outbound.mock.calls.some(([, request]) => request?.method === 'POST')).toBe(false);
  expect(await env.DB.prepare('SELECT original_content FROM entries WHERE id = ?').bind(entry.id).first('original_content'))
    .toBe('日'.repeat(2_100));
});

it.each([0, 1])('其他角色或成員有閱讀覆寫時不得通過（type %s）', async type => {
  const channel = privateChannel(target);
  channel.permission_overwrites.push({ id: '999', type, allow: '1024', deny: '0' });
  mockDisplayHttp().mockResolvedValueOnce(Response.json(channel));
  expect(await verifyDiaryChannel(target, AbortSignal.timeout(1_000))).toEqual({ ok: false, reason: 'privacy' });
});

it.each([
  ['管理員角色', '/roles', [{ id: '123', permissions: '0' }, { id: '999', permissions: '8' }]],
  ['不同的伺服器擁有者', '', { id: '123', owner_id: '999' }],
] as const)('%s 可繞過頻道覆寫時不得顯示', async (_name, suffix, metadata) => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url => {
    if (url === `https://discord.com/api/v10/guilds/123${suffix}`) return Response.json(metadata);
    return privacyResponse(url, target) ?? channelResponse();
  });
  expect(await verifyDiaryChannel(target, AbortSignal.timeout(1_000))).toEqual({ ok: false, reason: 'privacy' });
});

it.each([
  ['缺少覆寫', undefined],
  ['沒有 everyone 拒絕', []],
  ['無效位元欄位', [{ id: '123', type: 0, allow: '0', deny: 'bad' }]],
  ['自相矛盾覆寫', [{ id: '123', type: 0, allow: '1024', deny: '1024' }]],
  ['畸形覆寫', [null]],
])('隱私資料%s時停止顯示', async (_name, overwrites) => {
  mockDisplayHttp().mockResolvedValueOnce(Response.json({ ...privateChannel(target), permission_overwrites: overwrites }));
  expect(await verifyDiaryChannel(target, AbortSignal.timeout(1_000))).toMatchObject({ ok: false });
});

it.each([
  ['/users/@me', { id: '999', bot: false }],
  ['/users/@me', {}],
  ['/guilds/123', { id: '999', owner_id: '222' }],
  ['/guilds/123/roles', []],
  ['/guilds/123/roles', [{ id: '123', permissions: 'bad' }]],
  ['/guilds/123/roles', { roles: [] }],
  ['/guilds/123/roles', [null]],
] as const)('拒絕無法確認的身分或角色資料 %s %j', async (path, metadata) => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url => url === `https://discord.com/api/v10${path}`
    ? Response.json(metadata) : privacyResponse(url, target) ?? channelResponse());
  expect(await verifyDiaryChannel(target, AbortSignal.timeout(1_000))).toMatchObject({ ok: false });
});

it.each(['/users/@me', '/guilds/123', '/guilds/123/roles'])('隱私查詢 %s 失敗或逾時不能發送', async path => {
  const outbound = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, request) => {
    if (url === `https://discord.com/api/v10${path}`) return new Response(null, { status: 503 });
    return privacyResponse(url, target) ?? channelResponse();
  });
  expect(await verifyDiaryChannel(target, AbortSignal.timeout(1_000))).toMatchObject({ ok: false });
  outbound.mockImplementation(async (url, request) => {
    if (url === `https://discord.com/api/v10${path}`) {
      if (!request?.signal) throw new Error('缺少查詢期限');
      await scheduler.wait(100, { signal: request.signal });
    }
    return privacyResponse(url, target) ?? channelResponse();
  });
  expect(await verifyDiaryChannel(target, AbortSignal.timeout(20))).toEqual({ ok: false, reason: 'timeout' });
  expect(outbound.mock.calls.every(([, request]) => request?.method === 'GET')).toBe(true);
});

async function makeEntry() {
  await reset();
  await applyD1Migrations(env.DB, env.TEST_D1_MIGRATIONS);
  const result = await saveEntry(env.DB, {
    applicationId: '111', ownerId: '222', guildId: '123', submissionId: '333',
    originalContent: '日'.repeat(2_100), requestedDate: null, entryDate: '2026-11-25', createdAt: '2026-11-25T12:00:00Z',
  });
  if (result.status !== 'saved') throw new Error('未建立測試紀錄');
  return result.entry;
}

const channelResponse = () => Response.json(privateChannel(target));
const sentResponse = (id: string) => Response.json({ id, channel_id: '456' });

it('部分送達後只補送未確認片段，並沿用原本的 nonce', async () => {
  const entry = await makeEntry();
  const outbound = mockDisplayHttp()
    .mockResolvedValueOnce(channelResponse())
    .mockResolvedValueOnce(sentResponse('789'))
    .mockRejectedValueOnce(new TypeError('Network connection lost.'))
    .mockResolvedValueOnce(channelResponse())
    .mockResolvedValueOnce(sentResponse('790'));
  expect(await publishEntry(env.DB, entry, target, AbortSignal.timeout(2_000)))
    .toEqual({ status: 'failed', reason: 'uncertain', uncertain: true });
  expect(await publishEntry(env.DB, entry, target, AbortSignal.timeout(2_000))).toEqual({ status: 'sent' });
  expect(await publishEntry(env.DB, entry, target, AbortSignal.timeout(2_000))).toEqual({ status: 'sent' });
  const posts = outbound.mock.calls.filter(([, request]) => request?.method === 'POST');
  expect(posts).toHaveLength(3);
  expect(posts[2]?.[1]?.body).toBe(posts[1]?.[1]?.body);
  const rows = await env.DB.prepare('SELECT status, message_id FROM entry_messages WHERE entry_id = ? ORDER BY position')
    .bind(entry.id).all();
  expect(rows.results).toEqual([{ status: 'sent', message_id: '789' }, { status: 'sent', message_id: '790' }]);
});

it('有效鎖阻止同時發送，逾期工作可由另一個流程接手', async () => {
  const entry = await makeEntry();
  await env.DB.prepare('UPDATE entries SET display_lock_id = ?, display_lock_expires_at_ms = ? WHERE id = ?')
    .bind('interrupted', Date.now() + 35_000, entry.id).run();
  const outbound = mockDisplayHttp()
    .mockResolvedValueOnce(channelResponse())
    .mockResolvedValueOnce(sentResponse('789'))
    .mockResolvedValueOnce(sentResponse('790'));
  expect(await publishEntry(env.DB, entry, target, AbortSignal.timeout(2_000))).toEqual({ status: 'busy' });
  expect(outbound).not.toHaveBeenCalled();
  await env.DB.prepare('UPDATE entries SET display_lock_expires_at_ms = 0 WHERE id = ?').bind(entry.id).run();
  expect(await publishEntry(env.DB, entry, target, AbortSignal.timeout(2_000))).toEqual({ status: 'sent' });
  expect(outbound).toHaveBeenCalledTimes(3);
});

it('發送成功但進度寫入中斷時，保留可能已送達及相同 nonce', async () => {
  const entry = await makeEntry();
  const db = {
    prepare(sql: string) {
      if (sql.includes('SET status = ?, channel_id = ?, message_id = ?')) throw new Error('模擬進度中斷');
      return env.DB.prepare(sql);
    },
    batch: env.DB.batch.bind(env.DB),
  } as D1Database;
  const outbound = mockDisplayHttp()
    .mockResolvedValueOnce(channelResponse())
    .mockResolvedValueOnce(sentResponse('789'))
    .mockResolvedValueOnce(channelResponse())
    .mockResolvedValueOnce(sentResponse('789'))
    .mockResolvedValueOnce(sentResponse('790'));
  expect(await publishEntry(db, entry, target, AbortSignal.timeout(2_000)))
    .toEqual({ status: 'failed', reason: 'uncertain', uncertain: true });
  expect(await publishEntry(env.DB, entry, target, AbortSignal.timeout(2_000))).toEqual({ status: 'sent' });
  expect(outbound.mock.calls[1]?.[1]?.body).toBe(outbound.mock.calls[3]?.[1]?.body);
});

it('並行發送時只有取得鎖的操作接觸 Discord', async () => {
  const entry = await makeEntry();
  const channelStarted = Promise.withResolvers<void>();
  const release = Promise.withResolvers<Response>();
  const outbound = mockDisplayHttp()
    .mockImplementationOnce(() => { channelStarted.resolve(); return release.promise; })
    .mockResolvedValueOnce(sentResponse('789'))
    .mockResolvedValueOnce(sentResponse('790'));
  const first = publishEntry(env.DB, entry, target, AbortSignal.timeout(2_000));
  await channelStarted.promise;
  try {
    expect(await publishEntry(env.DB, entry, target, AbortSignal.timeout(2_000))).toEqual({ status: 'busy' });
    expect(outbound).toHaveBeenCalledTimes(1);
  } finally {
    release.resolve(channelResponse());
    expect(await first).toEqual({ status: 'sent' });
  }
});
