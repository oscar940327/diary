import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { unstable_readConfig as readConfig } from 'wrangler';
import { runRegistration } from './register-ping.ts';
import { designatedDiaryReaderId } from '../src/diary-reader.ts';

class EnvironmentError extends Error {}

// 只讀本機檔案，不查詢雲端，也不把秘密放入輸出摘要。
export async function checkEnvironments(directory: string, examples = false) {
  const targets = [];
  const privateSettings = [];
  for (const environment of ['test', 'production'] as const) {
    const folder = join(directory, 'environments', environment);
    const config = readConfig({ config: join(folder, 'wrangler.jsonc') });
    const vars = parseEnv(readFileSync(join(folder, examples ? '.dev.vars.example' : '.dev.vars'), 'utf8'));
    const idKeys = ['DISCORD_APPLICATION_ID', 'DISCORD_OWNER_ID', 'DISCORD_GUILD_ID',
      'DISCORD_DIARY_CHANNEL_ID', 'DISCORD_DIARY_READER_ID'];
    if (
      idKeys.some((key) => !/^[1-9]\d{0,19}$/.test(vars[key] ?? '')) ||
      !/^[a-fA-F0-9]{64}$/.test(vars.DISCORD_PUBLIC_KEY ?? '') ||
      !vars.DISCORD_BOT_TOKEN || /\s/.test(vars.DISCORD_BOT_TOKEN) ||
      vars.DISCORD_DIARY_READER_ID === vars.DISCORD_OWNER_ID ||
      vars.DISCORD_DIARY_READER_ID === vars.DISCORD_APPLICATION_ID
    ) {
      throw new EnvironmentError(`${environment} 設定缺少或無效，請檢查該目錄的 Discord 設定。`);
    }
    if (!examples && vars.DISCORD_DIARY_READER_ID !== designatedDiaryReaderId) {
      throw new EnvironmentError(`${environment} 的指定閱讀者 ID 與規格不符，請核對指定帳號。`);
    }
    const database = config.d1_databases.find((binding: { binding: string }) => binding.binding === 'DB');
    if (
      !config.name || !database?.database_name || database.remote !== false ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(database.database_id ?? '') ||
      resolve(folder, database.migrations_dir ?? '') !== resolve(directory, 'migrations')
    ) {
      throw new EnvironmentError(`${environment} 的 Worker／DB 設定無效，請核對名稱、獨立 ID、remote: false 及 migrations_dir。`);
    }
    targets.push({
      environment, worker: config.name, applicationId: vars.DISCORD_APPLICATION_ID,
      guildId: vars.DISCORD_GUILD_ID, database: database.database_name,
      databaseId: database.database_id, channelId: vars.DISCORD_DIARY_CHANNEL_ID,
      readerId: vars.DISCORD_DIARY_READER_ID,
    });
    privateSettings.push(vars);
  }
  const [test, production] = targets;
  const [testVars, productionVars] = privateSettings;
  if (
    test!.worker === production!.worker || test!.database === production!.database ||
    test!.databaseId!.toLowerCase() === production!.databaseId!.toLowerCase() ||
    ['DISCORD_APPLICATION_ID', 'DISCORD_PUBLIC_KEY', 'DISCORD_DIARY_CHANNEL_ID', 'DISCORD_BOT_TOKEN']
      .some((key) => testVars![key] === productionVars![key])
  ) {
    throw new EnvironmentError('測試與正式不可共用 Worker、資料庫、應用程式、公開金鑰、日記頻道或 Bot token。');
  }
  if (testVars!.DISCORD_DIARY_READER_ID !== productionVars!.DISCORD_DIARY_READER_ID) {
    throw new EnvironmentError('測試與正式的指定日記閱讀者必須相同，請分別核對兩組設定。');
  }
  const registration = parseEnv(readFileSync(join(directory, examples ? '.env.registration.example' : '.env.registration'), 'utf8'));
  for (const [index, target] of targets.entries()) {
    const prefix = `DISCORD_${target.environment.toUpperCase()}`;
    await runRegistration(['--env', target.environment, '--dry-run'], registration);
    if (
      registration[`${prefix}_APPLICATION_ID`] !== target.applicationId ||
      registration[`${prefix}_GUILD_ID`] !== target.guildId ||
      registration[`${prefix}_BOT_TOKEN`] !== privateSettings[index]!.DISCORD_BOT_TOKEN
    ) {
      throw new EnvironmentError(`${target.environment} 的註冊設定與 Worker 不一致，請核對應用程式、伺服器及 Bot token。`);
    }
  }
  return targets;
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && args[0] !== '--examples')) {
      throw new EnvironmentError('參數無效：只接受 --examples，省略時檢查本機實際設定檔。');
    }
    console.log(JSON.stringify(await checkEnvironments(process.cwd(), args[0] === '--examples')));
  } catch (error) {
    console.error(error instanceof EnvironmentError ? error.message : '環境檢查失敗，請檢查兩組設定檔與註冊設定，缺值不會自動補齊。');
    process.exitCode = 1;
  }
}
