import { applyD1Migrations, reset, type D1Migration } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import { saveEntry, type EntrySubmission } from '../src/entry-storage';
import { createDiscordFixture } from './helpers/discord';

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      TEST_D1_MIGRATIONS: D1Migration[];
    }
  }
}

type DiaryReply = { type: number; data: { flags: number; content: string; allowed_mentions: unknown; embeds: { description: string }[]; components: { components: { custom_id: string; options?: unknown }[] }[] } };

describe('/browse date index', () => {
  let discord: Awaited<ReturnType<typeof createDiscordFixture>>;

  beforeAll(async () => {
    discord = await createDiscordFixture();
  });

  beforeEach(async () => {
    await reset();
    await applyD1Migrations(env.DB, env.TEST_D1_MIGRATIONS);
  });

  function command() {
    return {
      application_id: discord.bindings.DISCORD_APPLICATION_ID,
      type: 2,
      guild_id: discord.bindings.DISCORD_GUILD_ID,
      member: { user: { id: discord.bindings.DISCORD_OWNER_ID } },
      data: { id: '456789012345678902', name: 'browse', type: 1 },
    };
  }

  async function send(interaction: unknown, db: D1Database = env.DB) {
    return worker.fetch(
      await discord.signedRequest(JSON.stringify(interaction)),
      { ...discord.bindings, DB: db },
    );
  }

  function component(customId: string, memberId = discord.bindings.DISCORD_OWNER_ID, guildId = discord.bindings.DISCORD_GUILD_ID) {
    return {
      application_id: discord.bindings.DISCORD_APPLICATION_ID,
      type: 3,
      guild_id: guildId,
      member: { user: { id: memberId } },
      data: { component_type: 2, custom_id: customId },
    };
  }

  async function read(date: string) {
    const request = command();
    const response = await send({
      ...request,
      data: { ...request.data, name: 'read', options: [{ name: 'date', type: 3, value: date }] },
    });
    return response.json() as Promise<DiaryReply>;
  }

  it('keeps a leap-day entry separate from its Taipei recording year and other applications', async () => {
    const entryDate = '2024-02-29';
    const createdAt = '2026-12-31T16:00:00.000Z';
    await saveEntry(env.DB, { ...baseSubmission, entryDate, requestedDate: entryDate, createdAt });
    await saveEntry(env.DB, {
      ...baseSubmission, entryDate, requestedDate: entryDate, createdAt,
      applicationId: '876543210987654321', submissionId: '765432109876543210', originalContent: '其他環境',
    });
    const index = await (await send(command())).json() as DiaryReply;
    expect(index.data.content).toContain('2024-02-29（1 筆）');
    expect(index.data.content).not.toContain('其他環境');
    const reply = await read(entryDate);
    expect(reply.data.content).toContain('日記日期 2024-02-29（1/1）');
    expect(reply.data.content).toContain('2027-01-01 00:00:00');
    expect(reply.data.embeds[0]?.description).toBe(baseSubmission.originalContent);
    expect((await read('2027-01-01')).data.content).toContain('查無日記');
  });

  it('suppresses mentions in previews, full text and page updates', async () => {
    const originalContent = '@everyone <@234567890123456789> <@&345678901234567890>';
    for (const hour of ['08', '09']) {
      await saveEntry(env.DB, { ...baseSubmission, originalContent, submissionId: 'mention-' + hour,
        createdAt: '2026-11-25T' + hour + ':00:00.000Z' });
    }
    const index = await (await send(command())).json() as DiaryReply;
    expect(index.data.content).toContain(originalContent);
    expect(index.data.allowed_mentions).toEqual({ parse: [] });
    const first = await read(baseSubmission.entryDate);
    const newer = component(first.data.components[0]!.components[0]!.custom_id);
    const second = await (await send(newer)).json() as DiaryReply;
    expect(first.data.flags).toBe(64);
    expect(second.type).toBe(7);
    for (const reply of [first, second]) {
      expect(reply.data.allowed_mentions).toEqual({ parse: [] });
      expect(reply.data.embeds[0]?.description).toBe(originalContent);
    }
  });

  it('reads the assigned day privately and distinguishes invalid and empty dates', async () => {
    await saveEntry(env.DB, { ...baseSubmission, createdAt: '2026-11-26T01:00:00.000Z' });
    expect((await read('2026-02-29')).data.content).toContain('YYYY-MM-DD');
    expect((await read('2026-11-26')).data.content).toContain('查無日記');
    const body = await read(baseSubmission.entryDate);
    expect(body.data.flags).toBe(64);
    expect(JSON.stringify(body.data)).toContain(baseSubmission.originalContent);
  });

  it('keeps 4000 characters private with Taipei time and only saved links', async () => {
    const originalContent = '文'.repeat(1999) + '🙂' + '\n中文'.repeat(666) + '尾';
    await saveEntry(env.DB, { ...baseSubmission, originalContent });
    const body = await read(baseSubmission.entryDate);
    expect(body.data.content).toContain('2026-11-25');
    expect(body.data.content).toContain('16:00:00');
    expect(body.data.content).not.toContain('https://');
    expect(body.data.embeds.map((e: { description: string }) => e.description).join('')).toBe(originalContent);
    expect(body.data.allowed_mentions).toEqual({ parse: [] });
    await env.DB.prepare(`INSERT INTO entry_messages
      (entry_id, position, content, nonce, status, channel_id, message_id)
      SELECT id, 1, 'old', 'nonce', 'sent', '123456789012345678', '345678901234567890' FROM entries`).run();
    // 本機 D1 的識別沒有對應的遠端訊息，閱讀仍應只依賴資料庫。
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('deleted message'));
    const saved = await read(baseSubmission.entryDate).finally(() => network.mockRestore());
    expect(saved.data.content).toContain('https://discord.com/channels/345678901234567890/123456789012345678/345678901234567890');
    expect(saved.data.embeds).toEqual(body.data.embeds);
  });

  it('opens the oldest entry from a select and navigates across an insertion', async () => {
    async function insert(hour: string) {
      await saveEntry(env.DB, { ...baseSubmission, submissionId: 'item-' + hour,
        originalContent: 'entry-' + hour, createdAt: '2026-11-25T' + hour + ':00:00.000Z' });
    }
    await insert('08');
    await insert('09');
    const index = await (await send(command())).json() as DiaryReply;
    const menu = index.data.components[0]!.components[0]!;
    expect(menu.options).toEqual([{ label: baseSubmission.entryDate, value: baseSubmission.entryDate }]);
    const select = { ...component(menu.custom_id), data: {
      custom_id: menu.custom_id, component_type: 3, values: [baseSubmission.entryDate],
    } };
    const first = await (await send(select)).json() as DiaryReply;
    expect(first.data.embeds[0]?.description).toBe('entry-08');
    expect(first.data.content).toContain('1/2');
    expect((await read(baseSubmission.entryDate)).data.embeds[0]?.description).toBe('entry-08');
    await insert('10');
    const next = component(first.data.components[0]!.components[0]!.custom_id);
    for (const action of [select, next]) {
      for (const denied of [{ ...action, guild_id: '890123456789012345' },
        { ...action, member: { user: { id: '789012345678901234' } } }]) {
        const prepare = vi.fn();
        expect(await (await send(denied, { prepare } as unknown as D1Database)).json())
          .toEqual({ type: 4, data: { content: '無法使用此指令', flags: 64 } });
        expect(prepare).not.toHaveBeenCalled();
      }
    }
    const second = await (await send(next)).json() as DiaryReply;
    expect(second.type).toBe(7);
    expect(second.data.content).toContain('2/3');
    expect(second.data.embeds[0]?.description).toBe('entry-09');
    const controls = second.data.components[0]!.components;
    const forward = component(controls.find(button => button.custom_id.startsWith('read:newer:'))!.custom_id);
    expect((await (await send(forward)).json() as DiaryReply).data.embeds[0]?.description).toBe('entry-10');
    const back = component(controls.find(button => button.custom_id.startsWith('read:older:'))!.custom_id);
    expect((await (await send(back)).json() as DiaryReply).data.embeds[0]?.description).toBe('entry-08');
  });

  const baseSubmission: EntrySubmission = {
    applicationId: '123456789012345678',
    ownerId: '234567890123456789',
    guildId: '345678901234567890',
    submissionId: '456789012345678901',
    originalContent: '日記內容',
    requestedDate: '2026-11-25',
    entryDate: '2026-11-25',
    createdAt: '2026-11-25T08:00:00.000Z',
  };

  it('privately explains when no diary dates exist', async () => {
    const response = await send(command());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      type: 4,
      data: {
        content: '目前沒有可瀏覽的日期。',
        flags: 64,
        allowed_mentions: { parse: [] },
      },
    });
  });

  it('shows at most 10 dates, daily counts, and each latest-entry snippet privately', async () => {
    const dates = [
      '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17',
      '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21',
      '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25',
    ];
    for (const entryDate of dates) {
      await saveEntry(env.DB, {
        ...baseSubmission,
        submissionId: `browse-${entryDate}-early`,
        entryDate,
        requestedDate: entryDate,
        createdAt: `${entryDate}T08:00:00.000Z`,
        originalContent: `較早片段 ${entryDate}`,
      });
    }
    const latestContent = `${'日'.repeat(79)}🫠不得顯示的後續`;
    await saveEntry(env.DB, {
      ...baseSubmission,
      submissionId: 'browse-2026-11-25-late',
      createdAt: '2026-11-25T09:00:00.000Z',
      originalContent: latestContent,
    });

    const response = await send(command());
    const body = await response.json() as DiaryReply;
    const content = body.data.content as string;
    const displayedDates = [...content.matchAll(/(2026-11-\d{2})（\d+ 筆）/g)].map(match => match[1]!);

    expect(response.status).toBe(200);
    expect(body.type).toBe(4);
    expect(body.data.flags).toBe(64);
    expect(body.data.allowed_mentions).toEqual({ parse: [] });
    expect(content).toContain('2026-11-25（2 筆）');
    expect(content).toContain(`${'日'.repeat(79)}🫠`);
    expect(content).not.toContain('不得顯示的後續');
    expect(content).not.toContain('較早片段 2026-11-25');
    expect(displayedDates).toEqual([
      '2026-11-25', '2026-11-24', '2026-11-23', '2026-11-22', '2026-11-21',
      '2026-11-20', '2026-11-19', '2026-11-18', '2026-11-17', '2026-11-16',
    ]);
    expect(content).not.toContain('2026-11-15');
    expect(content).toContain('2026-11-16（1 筆）');
    expect(content).toContain('較早片段 2026-11-16');
  });

  it('pages older and newer without duplicate or missing dates', async () => {
    const dates = [
      '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05',
      '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10',
      '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15',
      '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20',
      '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25',
    ];
    for (const entryDate of dates) {
      await saveEntry(env.DB, {
        ...baseSubmission,
        submissionId: `page-${entryDate}`,
        entryDate,
        requestedDate: entryDate,
        createdAt: `${entryDate}T08:00:00.000Z`,
        originalContent: `日記 ${entryDate}`,
      });
    }

    const firstResponse = await send(command());
    const firstBody = await firstResponse.json() as DiaryReply;
    const firstDates = [...(firstBody.data.content as string).matchAll(/(2026-11-\d{2})（\d+ 筆）/g)]
      .map(match => match[1]!);
    expect(firstBody.data.components.slice(1)).toEqual([
      {
        type: 1,
        components: [{ type: 2, style: 1, label: '較舊日期', custom_id: 'browse:older:2026-11-16' }],
      },
    ]);

    const secondResponse = await send(component('browse:older:2026-11-16'));
    const secondBody = await secondResponse.json() as DiaryReply;
    const secondDates = [...(secondBody.data.content as string).matchAll(/(2026-11-\d{2})（\d+ 筆）/g)]
      .map(match => match[1]!);
    expect(secondBody.type).toBe(7);
    expect(secondDates).toEqual([
      '2026-11-15', '2026-11-14', '2026-11-13', '2026-11-12', '2026-11-11',
      '2026-11-10', '2026-11-09', '2026-11-08', '2026-11-07', '2026-11-06',
    ]);
    expect(secondBody.data.components.slice(1)).toEqual([
      {
        type: 1,
        components: [
          { type: 2, style: 1, label: '較新日期', custom_id: 'browse:newer:2026-11-15' },
          { type: 2, style: 1, label: '較舊日期', custom_id: 'browse:older:2026-11-06' },
        ],
      },
    ]);

    const thirdResponse = await send(component('browse:older:2026-11-06'));
    const thirdBody = await thirdResponse.json() as DiaryReply;
    const thirdDates = [...(thirdBody.data.content as string).matchAll(/(2026-11-\d{2})（\d+ 筆）/g)]
      .map(match => match[1]!);
    expect(thirdDates).toEqual([
      '2026-11-05', '2026-11-04', '2026-11-03', '2026-11-02', '2026-11-01',
    ]);
    expect(thirdBody.data.components.slice(1)).toEqual([
      {
        type: 1,
        components: [{ type: 2, style: 1, label: '較新日期', custom_id: 'browse:newer:2026-11-05' }],
      },
    ]);

    const backResponse = await send(component('browse:newer:2026-11-05'));
    const backBody = await backResponse.json() as DiaryReply;
    const backDates = [...(backBody.data.content as string).matchAll(/(2026-11-\d{2})（\d+ 筆）/g)]
      .map(match => match[1]!);

    expect(backBody.type).toBe(7);
    expect(backDates).toEqual(secondDates);
    expect([...firstDates, ...secondDates, ...thirdDates]).toEqual([
      '2026-11-25', '2026-11-24', '2026-11-23', '2026-11-22', '2026-11-21',
      '2026-11-20', '2026-11-19', '2026-11-18', '2026-11-17', '2026-11-16',
      '2026-11-15', '2026-11-14', '2026-11-13', '2026-11-12', '2026-11-11',
      '2026-11-10', '2026-11-09', '2026-11-08', '2026-11-07', '2026-11-06',
      '2026-11-05', '2026-11-04', '2026-11-03', '2026-11-02', '2026-11-01',
    ]);
  });

  it.each(['another user', 'another guild'])(
    'rechecks owner and guild before querying D1 for a page button from %s', async (label) => {
      const memberId = label === 'another user' ? '789012345678901234' : discord.bindings.DISCORD_OWNER_ID;
      const guildId = label === 'another guild' ? '890123456789012345' : discord.bindings.DISCORD_GUILD_ID;
      const prepare = vi.fn(() => {
        throw new Error('D1 must not be queried for an unauthorized component');
      });
      const db = { prepare } as unknown as D1Database;
      const response = await send(component('browse:older:2026-11-16', memberId, guildId), db);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        type: 4,
        data: { content: '無法使用此指令', flags: 64 },
      });
      expect(prepare).not.toHaveBeenCalled();
    },
  );
});
