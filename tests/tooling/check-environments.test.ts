import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkEnvironments } from '../../scripts/check-environments';
import { designatedDiaryReaderId } from '../../src/diary-reader';

describe('Diary local environment preflight', () => {
  let directory: string;
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'diary-preflight-'));
    for (const environment of ['test', 'production']) {
      const target = join(directory, 'environments', environment);
      mkdirSync(target, { recursive: true });
      for (const file of ['wrangler.jsonc', '.dev.vars.example']) {
        const contents = readFileSync(`environments/${environment}/${file}`, 'utf8');
        const fixtureId = environment === 'test'
          ? '00000000-0000-0000-0000-000000000002'
          : '00000000-0000-0000-0000-000000000003';
        writeFileSync(join(target, file), file === 'wrangler.jsonc'
          ? contents.replace(/("database_id": ")[^"]+/, (_match, prefix: string) =>
            prefix + fixtureId)
          : contents);
      }
      const variables = readFileSync(join(target, '.dev.vars.example'), 'utf8')
        .replace(/^DISCORD_DIARY_READER_ID=.*$/m, `DISCORD_DIARY_READER_ID=${designatedDiaryReaderId}`);
      writeFileSync(join(target, '.dev.vars'), variables);
    }
    writeFileSync(join(directory, '.env.registration'), readFileSync('.env.registration.example'));
    writeFileSync(join(directory, '.env.registration.example'), readFileSync('.env.registration.example'));
  });
  afterEach(() => { vi.restoreAllMocks(); rmSync(directory, { recursive: true, force: true }); });

  it('returns both local targets without HTTP or credentials', async () => {
    const http = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no remote access'));
    const result = await checkEnvironments(directory);
    expect(result).toEqual([
      { environment: 'test', worker: 'diary-test', applicationId: '111111111111111111', guildId: '444444444444444444', database: 'diary-test', databaseId: '00000000-0000-0000-0000-000000000002', channelId: '555555555555555555', readerId: designatedDiaryReaderId },
      { environment: 'production', worker: 'diary-production', applicationId: '222222222222222222', guildId: '444444444444444444', database: 'diary-production', databaseId: '00000000-0000-0000-0000-000000000003', channelId: '666666666666666666', readerId: designatedDiaryReaderId },
    ]);
    expect(http).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain('BOT_TOKEN');
  });

  it('keeps the configured reader aligned with the diary specification', () => {
    expect(designatedDiaryReaderId).toBe('1358370042936561809');
  });

  it.each(['DISCORD_PUBLIC_KEY', 'DISCORD_APPLICATION_ID', 'DISCORD_OWNER_ID', 'DISCORD_GUILD_ID', 'DISCORD_DIARY_CHANNEL_ID', 'DISCORD_DIARY_READER_ID', 'DISCORD_BOT_TOKEN'])(
    'rejects missing %s rather than loading the other environment', async (key) => {
      const file = join(directory, 'environments/test/.dev.vars');
      writeFileSync(file, readFileSync(file, 'utf8').replace(new RegExp(`^${key}=.*$`, 'm'), ''));
      await expect(checkEnvironments(directory)).rejects.toThrow('test');
    },
  );

  it.each(['bad-id', '999999999999999999999', '111111111111111111', '333333333333333333'])(
    'rejects invalid or privileged diary reader ID %s', async readerId => {
      const file = join(directory, 'environments/test/.dev.vars');
      writeFileSync(file, readFileSync(file, 'utf8').replace(/^DISCORD_DIARY_READER_ID=.*$/m,
        `DISCORD_DIARY_READER_ID=${readerId}`));
      await expect(checkEnvironments(directory)).rejects.toThrow('test');
    },
  );

  it('does not use the test reader when production reader is missing', async () => {
    const file = join(directory, 'environments/production/.dev.vars');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/^DISCORD_DIARY_READER_ID=.*$/m, ''));
    await expect(checkEnvironments(directory)).rejects.toThrow('production');
  });

  it('rejects different diary readers across test and production', async () => {
    const file = join(directory, 'environments/production/.dev.vars');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/^DISCORD_DIARY_READER_ID=.*$/m,
      'DISCORD_DIARY_READER_ID=888888888888888888'));
    await expect(checkEnvironments(directory)).rejects.toThrow('閱讀者');
  });

  it('rejects the same valid but non-designated reader in both environments', async () => {
    for (const environment of ['test', 'production']) {
      const file = join(directory, `environments/${environment}/.dev.vars`);
      writeFileSync(file, readFileSync(file, 'utf8').replace(/^DISCORD_DIARY_READER_ID=.*$/m,
        'DISCORD_DIARY_READER_ID=999999999999999999'));
    }
    await expect(checkEnvironments(directory)).rejects.toThrow('指定閱讀者 ID 與規格不符');
  });

  it.each(['DISCORD_PUBLIC_KEY', 'DISCORD_APPLICATION_ID', 'DISCORD_DIARY_CHANNEL_ID', 'DISCORD_BOT_TOKEN'])(
    'rejects a shared %s across Worker settings', async (key) => {
      const test = parseEnv(readFileSync(join(directory, 'environments/test/.dev.vars'), 'utf8'));
      const file = join(directory, 'environments/production/.dev.vars');
      writeFileSync(file, readFileSync(file, 'utf8').replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${test[key]}`));
      await expect(checkEnvironments(directory)).rejects.toThrow('不可共用');
    },
  );

  it.each([
    ['diary-production', 'diary-test'],
    ['00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002'],
  ])('rejects a shared Worker/database target: %s', async (from, to) => {
    const file = join(directory, 'environments/production/wrangler.jsonc');
    writeFileSync(file, readFileSync(file, 'utf8').replaceAll(from, to));
    await expect(checkEnvironments(directory)).rejects.toThrow('不可共用');
  });

  it.each(['"binding": "DB"', '"database_id": "00000000-0000-0000-0000-000000000002"', '"remote": false', '"migrations_dir": "../../migrations"'])(
    'rejects an unusable DB binding: %s', async (setting) => {
      const file = join(directory, 'environments/test/wrangler.jsonc');
      const replacement = setting.startsWith('"remote"') ? '"remote": true' : setting.startsWith('"binding"') ? '"binding": "OTHER"' : setting.startsWith('"migrations_dir"') ? '"migrations_dir": "missing"' : '"database_id": "invalid"';
      writeFileSync(file, readFileSync(file, 'utf8').replace(setting, replacement));
      await expect(checkEnvironments(directory)).rejects.toThrow('test');
    },
  );

  it.each(['APPLICATION_ID', 'GUILD_ID', 'BOT_TOKEN'])('rejects mismatched %s between registration and Worker', async (key) => {
    const file = join(directory, '.env.registration');
    writeFileSync(file, readFileSync(file, 'utf8').replace(new RegExp(`^DISCORD_TEST_${key}=.*$`, 'm'), `DISCORD_TEST_${key}=${key === 'BOT_TOKEN' ? 'OTHER_FAKE_TOKEN' : '999999999999999999'}`));
    await expect(checkEnvironments(directory)).rejects.toThrow('註冊');
  });

  it('only loads examples when explicitly requested and never falls back from a missing real file', async () => {
    rmSync(join(directory, 'environments/test/.dev.vars'));
    await expect(checkEnvironments(directory)).rejects.toThrow();
    await expect(checkEnvironments(directory, true)).resolves.toHaveLength(2);
  });

  it('runs the real check CLI with examples', () => {
    const cli = resolve('scripts/check-environments.ts');
    const good = spawnSync(process.execPath, [cli, '--examples'], { cwd: directory, encoding: 'utf8', timeout: 10_000 });
    expect(good.status).toBe(0);
    expect(JSON.parse(good.stdout)).toHaveLength(2);
  }, 15_000);

  it('rejects unknown check CLI arguments', () => {
    const bad = spawnSync(process.execPath, [resolve('scripts/check-environments.ts'), '--bogus'], { cwd: directory, encoding: 'utf8', timeout: 10_000 });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('參數');
  }, 15_000);

  it('does not leak credentials or stack traces from failed checks', () => {
    writeFileSync(join(directory, 'environments/test/.dev.vars'), 'DISCORD_BOT_TOKEN=secret-never-print');
    const missing = spawnSync(process.execPath, [resolve('scripts/check-environments.ts')], { cwd: directory, encoding: 'utf8', timeout: 10_000 });
    expect(missing.status).toBe(1);
    expect(missing.stdout + missing.stderr).not.toContain('secret-never-print');
    expect(missing.stderr).not.toContain('at checkEnvironments');
  }, 15_000);
});
