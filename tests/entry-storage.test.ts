import { applyD1Migrations, reset, type D1Migration } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import {
  findEntryBySubmission,
  listEntriesByDate,
  listEntryDateSummaries,
  saveEntry,
  type EntrySubmission,
} from '../src/entry-storage';

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      TEST_D1_MIGRATIONS: D1Migration[];
    }
  }
}

// Workers 測試同檔共用儲存空間，每個案例重建自己的資料庫狀態。
beforeEach(async () => {
  await reset();
  await applyD1Migrations(env.DB, env.TEST_D1_MIGRATIONS);
});

const submission: EntrySubmission = {
  applicationId: '111111111111111111',
  ownerId: '222222222222222222',
  guildId: '333333333333333333',
  submissionId: '444444444444444444',
  originalContent: "  今天的日記 🐈\r\n\n保留 '引號' 和空白  ",
  requestedDate: '2026-11-23',
  entryDate: '2026-11-23',
  createdAt: '2026-11-25T09:30:00.000Z',
};

it('saves and retrieves the exact original content with a stable ID and pending display', async () => {
  const result = await saveEntry(env.DB, submission);

  expect(result).toMatchObject({
    status: 'saved',
    entry: { ...submission, id: expect.any(String), displayStatus: 'pending' },
  });
  expect(await findEntryBySubmission(env.DB, submission)).toEqual(
    result.status === 'saved' ? result.entry : undefined,
  );
});

it('propagates D1 failures when the database schema is unavailable', async () => {
  await reset();

  await expect(saveEntry(env.DB, submission)).rejects.toThrow(/no such table: entries/);
  await expect(findEntryBySubmission(env.DB, submission)).rejects.toThrow(/no such table: entries/);
});

it('creates one entry when the same submission arrives concurrently', async () => {
  const results = await Promise.all([
    saveEntry(env.DB, submission),
    saveEntry(env.DB, submission),
  ]);

  expect(results.map(result => result.status).sort()).toEqual(['duplicate', 'saved']);
  const entry = await findEntryBySubmission(env.DB, submission);
  expect(results[0]).toHaveProperty('entry', entry);
  expect(results[1]).toHaveProperty('entry', entry);
});

it.each([
  { originalContent: '改過的原文' },
  { requestedDate: '2026-11-24', entryDate: '2026-11-24' },
])('reports a conflict when a repeated submission changes its input', async (changes) => {
  const saved = await saveEntry(env.DB, submission);

  expect(await saveEntry(env.DB, { ...submission, ...changes })).toEqual({ status: 'conflict' });
  expect(saved).toHaveProperty('entry', await findEntryBySubmission(env.DB, submission));
});

it('keeps the original date and timestamp when a blank-date submission is replayed on another day', async () => {
  const first = { ...submission, requestedDate: null, entryDate: '2026-11-25' };
  const saved = await saveEntry(env.DB, first);
  const replay = await saveEntry(env.DB, {
    ...first,
    entryDate: '2026-11-26',
    createdAt: '2026-11-25T16:00:00.000Z',
  });

  expect(replay).toMatchObject({
    status: 'duplicate',
    entry: { requestedDate: null, entryDate: '2026-11-25', createdAt: '2026-11-25T09:30:00.000Z' },
  });
  expect(saved).toHaveProperty('entry', await findEntryBySubmission(env.DB, first));
});

it('preserves identical content as separate entries when the submission IDs differ', async () => {
  const second = { ...submission, submissionId: '555555555555555555' };

  await expect(saveEntry(env.DB, submission)).resolves.toHaveProperty('status', 'saved');
  await expect(saveEntry(env.DB, second)).resolves.toHaveProperty('status', 'saved');

  const firstEntry = await findEntryBySubmission(env.DB, submission);
  const secondEntry = await findEntryBySubmission(env.DB, second);
  expect(firstEntry?.id).not.toBe(secondEntry?.id);
});

it('same entry but submit at defferent date', async () => {
  const second = { ...submission, submissionId: '555555555555555555', requestedDate: '2026-11-24', entryDate: '2026-11-24' };

  await expect(saveEntry(env.DB, submission)).resolves.toHaveProperty('status', 'saved');
  await expect(saveEntry(env.DB, second)).resolves.toHaveProperty('status', 'saved');

  const firstEntry = await findEntryBySubmission(env.DB, submission);
  const secondEntry = await findEntryBySubmission(env.DB, second);

  expect(firstEntry?.id).not.toBe(secondEntry?.id);

  const result = await listEntriesByDate(env.DB, {
    applicationId: submission.applicationId,
    ownerId: submission.ownerId,
    guildId: submission.guildId,
  }, '2026-11-23');

  expect(result.map(entry => entry.entryDate)).toEqual(['2026-11-23']);
});

it('diaries established at the same day, from new to old', async () => {
  const older = {
    ...submission,
    submissionId: '555555555555555555',
    createdAt: '2026-11-25T08:30:00.000Z',
  };

  await expect(saveEntry(env.DB, older)).resolves.toHaveProperty('status', 'saved');
  await expect(saveEntry(env.DB, submission)).resolves.toHaveProperty('status', 'saved');

  const result = await listEntriesByDate(env.DB, {
    applicationId: submission.applicationId,
    ownerId: submission.ownerId,
    guildId: submission.guildId,
  }, '2026-11-23');

  expect(result.map(entry => entry.submissionId)).toEqual([
    submission.submissionId,
    older.submissionId,
  ])
});

it('two diaries established at the same time but different submissionId', async () => {
  const second = {
    ...submission,
    submissionId: '555555555555555555',
  };

  await expect(saveEntry(env.DB, second)).resolves.toHaveProperty('status', 'saved');
  await expect(saveEntry(env.DB, submission)).resolves.toHaveProperty('status', 'saved');

  const result = await listEntriesByDate(env.DB, {
    applicationId: submission.applicationId,
    ownerId: submission.ownerId,
    guildId: submission.guildId,
  }, '2026-11-23');

  const savedSubmission = await findEntryBySubmission(env.DB, submission);
  const savedSecond = await findEntryBySubmission(env.DB, second);

  if(savedSubmission === null || savedSecond === null){
    throw new Error('Expected both entries to exists');
  }

  const actualIds = result.map(entry => entry.id);
  const expectedIds = [savedSubmission.id, savedSecond.id].sort();

  expect(actualIds).toEqual(expectedIds);
});

it('will it return empty list when no entries match the requested date', async () =>{
  const result = await listEntriesByDate(env.DB, {
    applicationId: submission.applicationId,
    ownerId: submission.ownerId,
    guildId: submission.guildId,
  }, '2026-11-23')

  expect(result).toEqual([]);
});

it.each([
  { applicationId: '666666666666666666' },
  { guildId: '777777777777777777' },
  { ownerId: '888888888888888888' },
])('cannot retrieve an entry outside its submission scope', async (otherScope) => {
  await saveEntry(env.DB, submission);

  expect(await findEntryBySubmission(env.DB, { ...submission, ...otherScope })).toBeNull();
});

it.each([
  { applicationId: '666666666666666666' },
  { guildId: '777777777777777777' },
  { ownerId: '888888888888888888' },
])('dose not return entries outside the requested scope', async (otherScope) => {
  await saveEntry(env.DB, submission);

  const result = await listEntriesByDate(env.DB, {
    ...submission,
    ...otherScope,
  }, '2026-11-23');

  expect(result).toEqual([]);
});

const dateBrowseScope = {
  applicationId: '111111111111111111',
  ownerId: '222222222222222222',
  guildId: '333333333333333333',
};

function dateBrowseSubmission(
  entryDate: string,
  submissionId: string,
  createdAt: string,
  originalContent: string,
): EntrySubmission {
  return {
    ...dateBrowseScope,
    submissionId,
    originalContent,
    requestedDate: entryDate,
    entryDate,
    createdAt,
  };
}

it('lists the 10 newest dates with each date count and the newest entry snippet', async () => {
  const dates = [
    '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17',
    '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21',
    '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25',
  ];
  const savedSubmissions: EntrySubmission[] = [];

  for (const entryDate of dates) {
    const submissionForDate = dateBrowseSubmission(
      entryDate,
      `browse-${entryDate}-early`,
      `${entryDate}T08:00:00.000Z`,
      `較早內容 ${entryDate}`,
    );
    savedSubmissions.push(submissionForDate);
    await saveEntry(env.DB, submissionForDate);
  }

  await saveEntry(env.DB, {
    ...dateBrowseSubmission(
      '2026-12-01',
      'browse-other-owner',
      '2026-12-01T08:00:00.000Z',
      '其他範圍的日記',
    ),
    ownerId: '888888888888888888',
  });

  const longLatestContent = `${'日'.repeat(79)}🫠還有後續文字`;
  const latestSubmission = dateBrowseSubmission(
    '2026-11-25',
    'browse-2026-11-25-late',
    '2026-11-25T09:00:00.000Z',
    longLatestContent,
  );
  savedSubmissions.push(latestSubmission);
  await saveEntry(env.DB, latestSubmission);

  const beforeQuery = await Promise.all(
    savedSubmissions.map(item => findEntryBySubmission(env.DB, item)),
  );
  const page = await listEntryDateSummaries(env.DB, dateBrowseScope);
  const afterQuery = await Promise.all(
    savedSubmissions.map(item => findEntryBySubmission(env.DB, item)),
  );

  expect(page.dates).toEqual([
    { entryDate: '2026-11-25', entryCount: 2, snippet: `${'日'.repeat(79)}🫠` },
    { entryDate: '2026-11-24', entryCount: 1, snippet: '較早內容 2026-11-24' },
    { entryDate: '2026-11-23', entryCount: 1, snippet: '較早內容 2026-11-23' },
    { entryDate: '2026-11-22', entryCount: 1, snippet: '較早內容 2026-11-22' },
    { entryDate: '2026-11-21', entryCount: 1, snippet: '較早內容 2026-11-21' },
    { entryDate: '2026-11-20', entryCount: 1, snippet: '較早內容 2026-11-20' },
    { entryDate: '2026-11-19', entryCount: 1, snippet: '較早內容 2026-11-19' },
    { entryDate: '2026-11-18', entryCount: 1, snippet: '較早內容 2026-11-18' },
    { entryDate: '2026-11-17', entryCount: 1, snippet: '較早內容 2026-11-17' },
    { entryDate: '2026-11-16', entryCount: 1, snippet: '較早內容 2026-11-16' },
  ]);
  expect(page).toMatchObject({ hasOlder: true, hasNewer: false });
  expect(afterQuery).toEqual(beforeQuery);
});

it('uses older and newer date cursors without repeating or skipping dates', async () => {
  const dates = [
    '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05',
    '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10',
    '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15',
    '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20',
    '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25',
  ];

  for (const entryDate of dates) {
    await saveEntry(env.DB, dateBrowseSubmission(
      entryDate,
      `cursor-${entryDate}`,
      `${entryDate}T08:00:00.000Z`,
      `日記 ${entryDate}`,
    ));
  }

  const newestPage = await listEntryDateSummaries(env.DB, dateBrowseScope);
  await saveEntry(env.DB, dateBrowseSubmission(
    '2026-11-26',
    'cursor-added-after-first-page',
    '2026-11-26T08:00:00.000Z',
    '之後新增的日記',
  ));
  const olderPage = await listEntryDateSummaries(env.DB, dateBrowseScope, {
    entryDate: newestPage.dates.at(-1)!.entryDate,
    direction: 'older',
  });
  const oldestPage = await listEntryDateSummaries(env.DB, dateBrowseScope, {
    entryDate: olderPage.dates.at(-1)!.entryDate,
    direction: 'older',
  });
  const backToNewerPage = await listEntryDateSummaries(env.DB, dateBrowseScope, {
    entryDate: olderPage.dates[0]!.entryDate,
    direction: 'newer',
  });
  const newestDatesAfterInsert = await listEntryDateSummaries(env.DB, dateBrowseScope, {
    entryDate: newestPage.dates[0]!.entryDate,
    direction: 'newer',
  });

  expect(newestPage.dates.map(item => item.entryDate)).toEqual([
    '2026-11-25', '2026-11-24', '2026-11-23', '2026-11-22', '2026-11-21',
    '2026-11-20', '2026-11-19', '2026-11-18', '2026-11-17', '2026-11-16',
  ]);
  expect(olderPage.dates.map(item => item.entryDate)).toEqual([
    '2026-11-15', '2026-11-14', '2026-11-13', '2026-11-12', '2026-11-11',
    '2026-11-10', '2026-11-09', '2026-11-08', '2026-11-07', '2026-11-06',
  ]);
  expect(oldestPage.dates.map(item => item.entryDate)).toEqual([
    '2026-11-05', '2026-11-04', '2026-11-03', '2026-11-02', '2026-11-01',
  ]);
  expect(backToNewerPage.dates.map(item => item.entryDate)).toEqual(newestPage.dates.map(item => item.entryDate));
  expect(newestPage).toMatchObject({ hasOlder: true, hasNewer: false });
  expect(olderPage).toMatchObject({ hasOlder: true, hasNewer: true });
  expect(oldestPage).toMatchObject({ hasOlder: false, hasNewer: true });
  expect(backToNewerPage).toMatchObject({ hasOlder: true, hasNewer: true });
  expect(newestDatesAfterInsert.dates.map(item => item.entryDate)).toEqual(['2026-11-26']);
  expect(newestDatesAfterInsert).toMatchObject({ hasOlder: true, hasNewer: false });
});
