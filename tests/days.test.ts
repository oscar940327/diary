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

describe('/days date index', () => {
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
      data: { id: '456789012345678902', name: 'days', type: 1 },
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
        submissionId: `days-${entryDate}-early`,
        entryDate,
        requestedDate: entryDate,
        createdAt: `${entryDate}T08:00:00.000Z`,
        originalContent: `較早片段 ${entryDate}`,
      });
    }
    const latestContent = `${'日'.repeat(79)}🫠不得顯示的後續`;
    await saveEntry(env.DB, {
      ...baseSubmission,
      submissionId: 'days-2026-11-25-late',
      createdAt: '2026-11-25T09:00:00.000Z',
      originalContent: latestContent,
    });

    const response = await send(command());
    const body = await response.json();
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
    const firstBody = await firstResponse.json();
    const firstDates = [...(firstBody.data.content as string).matchAll(/(2026-11-\d{2})（\d+ 筆）/g)]
      .map(match => match[1]!);
    expect(firstBody.data.components).toEqual([
      {
        type: 1,
        components: [{ type: 2, style: 1, label: '較舊日期', custom_id: 'days:older:2026-11-16' }],
      },
    ]);

    const secondResponse = await send(component('days:older:2026-11-16'));
    const secondBody = await secondResponse.json();
    const secondDates = [...(secondBody.data.content as string).matchAll(/(2026-11-\d{2})（\d+ 筆）/g)]
      .map(match => match[1]!);
    expect(secondBody.type).toBe(7);
    expect(secondDates).toEqual([
      '2026-11-15', '2026-11-14', '2026-11-13', '2026-11-12', '2026-11-11',
      '2026-11-10', '2026-11-09', '2026-11-08', '2026-11-07', '2026-11-06',
    ]);
    expect(secondBody.data.components).toEqual([
      {
        type: 1,
        components: [
          { type: 2, style: 1, label: '較新日期', custom_id: 'days:newer:2026-11-15' },
          { type: 2, style: 1, label: '較舊日期', custom_id: 'days:older:2026-11-06' },
        ],
      },
    ]);

    const thirdResponse = await send(component('days:older:2026-11-06'));
    const thirdBody = await thirdResponse.json();
    const thirdDates = [...(thirdBody.data.content as string).matchAll(/(2026-11-\d{2})（\d+ 筆）/g)]
      .map(match => match[1]!);
    expect(thirdDates).toEqual([
      '2026-11-05', '2026-11-04', '2026-11-03', '2026-11-02', '2026-11-01',
    ]);
    expect(thirdBody.data.components).toEqual([
      {
        type: 1,
        components: [{ type: 2, style: 1, label: '較新日期', custom_id: 'days:newer:2026-11-05' }],
      },
    ]);

    const backResponse = await send(component('days:newer:2026-11-05'));
    const backBody = await backResponse.json();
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
      const response = await send(component('days:older:2026-11-16', memberId, guildId), db);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        type: 4,
        data: { content: '無法使用此指令', flags: 64 },
      });
      expect(prepare).not.toHaveBeenCalled();
    },
  );
});
