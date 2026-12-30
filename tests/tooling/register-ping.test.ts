import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runRegistration } from '../../scripts/register-ping';

// 只攔截外部 HTTP，設定與指令參數仍交給真正的工具入口處理。
describe('Discord single-command registration tool', () => {
  const env = {
    DISCORD_TEST_APPLICATION_ID: '111111111111111111',
    DISCORD_TEST_GUILD_ID: '333333333333333333',
    DISCORD_TEST_BOT_TOKEN: 'fake-test-token',
    DISCORD_PRODUCTION_APPLICATION_ID: '222222222222222222',
    DISCORD_PRODUCTION_GUILD_ID: '444444444444444444',
    DISCORD_PRODUCTION_BOT_TOKEN: 'fake-production-token',
  };
  let http: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>;

  beforeEach(() => {
    http = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([
    { args: [] }, { args: ['--dry-run'] }, { args: ['--env'] }, { args: ['--env', 'other'] },
    { args: ['--env', 'test', '--env', 'production'] }, { args: ['--env', 'test', '--unknown'] },
  ])('requires exactly one supported environment: $args', async ({ args }) => {
    await expect(runRegistration(args, env)).rejects.toThrow('參數');
    expect(http).not.toHaveBeenCalled();
  });

  it.each(['APPLICATION_ID', 'GUILD_ID', 'BOT_TOKEN'])(
    'does not fall back to production when test %s is missing', async (setting) => {
      const missing: Record<string, string | undefined> = { ...env };
      delete missing[`DISCORD_TEST_${setting}`];

      await expect(runRegistration(['--env', 'test'], missing)).rejects.toThrow('環境設定');
      expect(http).not.toHaveBeenCalled();
    },
  );

  it('does not fall back to test or unprefixed settings for production', async () => {
    const missing: Record<string, string | undefined> = {
      ...env, DISCORD_APPLICATION_ID: env.DISCORD_TEST_APPLICATION_ID,
      DISCORD_GUILD_ID: env.DISCORD_TEST_GUILD_ID, DISCORD_BOT_TOKEN: env.DISCORD_TEST_BOT_TOKEN,
    };
    delete missing.DISCORD_PRODUCTION_APPLICATION_ID;

    await expect(runRegistration(['--env', 'production'], missing)).rejects.toThrow('環境設定');
    expect(http).not.toHaveBeenCalled();
  });

  it.each([
    ['DISCORD_TEST_APPLICATION_ID', ''], ['DISCORD_TEST_APPLICATION_ID', 'not-an-id'],
    ['DISCORD_TEST_GUILD_ID', '333/commands'], ['DISCORD_TEST_BOT_TOKEN', ''],
    ['DISCORD_TEST_BOT_TOKEN', 'invalid token'],
  ])('rejects invalid configuration for %s', async (setting, value) => {
    await expect(runRegistration(['--env', 'test'], { ...env, [setting]: value }))
      .rejects.toThrow('環境設定');
    expect(http).not.toHaveBeenCalled();
  });

  it.each(['test', 'production'])('dry run shows the %s target without HTTP or token output', async (environment) => {
    const result = await runRegistration(['--env', environment, '--dry-run'], env);

    expect(result).toEqual({
      environment,
      applicationId: environment === 'test' ? '111111111111111111' : '222222222222222222',
      guildId: environment === 'test' ? '333333333333333333' : '444444444444444444',
      command: 'ping', dryRun: true,
    });
    expect(http).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(env.DISCORD_TEST_BOT_TOKEN);
    expect(JSON.stringify(result)).not.toContain(env.DISCORD_PRODUCTION_BOT_TOKEN);
  });

  it.each([
    ['test', '111111111111111111', '333333333333333333', 'fake-test-token'],
    ['production', '222222222222222222', '444444444444444444', 'fake-production-token'],
  ])('only creates or updates the single ping command for %s', async (environment, application, guild, token) => {
    const result = await runRegistration(['--env', environment], env);

    expect(http).toHaveBeenCalledExactlyOnceWith(
      `https://discord.com/api/v10/applications/${application}/guilds/${guild}/commands`,
      {
        method: 'POST', redirect: 'error',
        headers: {
          Authorization: `Bot ${token}`, 'Content-Type': 'application/json',
          'User-Agent': 'DiscordBot (https://github.com/oscar940327/diary, 2.0.0)',
        },
        body: JSON.stringify({ name: 'ping', type: 1, description: '確認 Diary 後端連通' }),
      },
    );
    expect(result.dryRun).toBe(false);
    expect(JSON.stringify(result)).not.toContain(token);
  });

  it.each([200, 201])('accepts Discord create/update success status %s', async (status) => {
    http.mockResolvedValue(new Response('{}', { status }));

    await expect(runRegistration(['--env', 'test'], env)).resolves.toMatchObject({ dryRun: false });
  });

  it.each([401, 403, 429, 500])('reports HTTP %s without echoing the response body', async (status) => {
    http.mockResolvedValue(new Response(env.DISCORD_TEST_BOT_TOKEN, { status }));

    const output = await runRegistration(['--env', 'test'], env).catch(String);
    expect(output).toContain('註冊失敗');
    expect(output).toContain(String(status));
    expect(output).not.toContain(env.DISCORD_TEST_BOT_TOKEN);
  });

  it('does not expose tokens in network errors', async () => {
    http.mockRejectedValue(new Error(env.DISCORD_TEST_BOT_TOKEN));

    const output = await runRegistration(['--env', 'test'], env).catch(String);
    expect(output).toContain('註冊失敗');
    expect(output).not.toContain(env.DISCORD_TEST_BOT_TOKEN);
  });

  it.each(['APPLICATION_ID', 'BOT_TOKEN'])('rejects a shared %s between test and production', async (setting) => {
    await expect(runRegistration(['--env', 'test'], {
      ...env,
      [`DISCORD_PRODUCTION_${setting}`]: env[`DISCORD_TEST_${setting}` as keyof typeof env],
    })).rejects.toThrow('環境設定');
    expect(http).not.toHaveBeenCalled();
  });

  it.each(['test', 'production'])('registers only /record in %s without replacing /ping', async (environment) => {
    const commands = new Map([['ping', { name: 'ping', type: 1 }], ['another', { name: 'another', type: 1 }]]);
    http.mockImplementation(async (url, init) => {
      expect(String(url)).toBe(`https://discord.com/api/v10/applications/${environment === 'test' ? env.DISCORD_TEST_APPLICATION_ID : env.DISCORD_PRODUCTION_APPLICATION_ID}/guilds/${environment === 'test' ? env.DISCORD_TEST_GUILD_ID : env.DISCORD_PRODUCTION_GUILD_ID}/commands`);
      expect(init?.method).toBe('POST');
      const command = JSON.parse(String(init?.body));
      expect(command).toEqual({ name: 'record', type: 1, description: '記錄一筆私人日記' });
      commands.set(command.name, command);
      return new Response('{}', { status: 201 });
    });
    const result = await runRegistration(['--env', environment, '--command', 'record'], env);
    expect(result).toMatchObject({ environment, command: 'record', dryRun: false });
    expect([...commands.keys()]).toEqual(['ping', 'another', 'record']);
    expect(http).toHaveBeenCalledTimes(1);
  });

  it.each(['test', 'production'])('/record dry run for %s never calls Discord or reveals tokens', async (environment) => {
    const result = await runRegistration(['--command', 'record', '--env', environment, '--dry-run'], env);
    expect(result).toMatchObject({ environment, command: 'record', dryRun: true });
    expect(http).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toMatch(/fake-test-token|fake-production-token/);
  });

  it.each([
    ['test', '111111111111111111', '333333333333333333'],
    ['production', '222222222222222222', '444444444444444444'],
  ])('/browse dry run for %s reports only the selected environment target', async (environment, applicationId, guildId) => {
    const result = await runRegistration(['--command', 'browse', '--env', environment, '--dry-run'], env);

    expect(result).toEqual({ environment, applicationId, guildId, command: 'browse', dryRun: true });
    expect(http).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toMatch(/fake-test-token|fake-production-token/);
  });

  it.each([
    ['test', '111111111111111111', '333333333333333333', 'fake-test-token'],
    ['production', '222222222222222222', '444444444444444444', 'fake-production-token'],
  ])('registers only the /browse command for %s guild', async (environment, applicationId, guildId, token) => {
    const result = await runRegistration(['--env', environment, '--command', 'browse'], env);

    expect(http).toHaveBeenCalledExactlyOnceWith(
      `https://discord.com/api/v10/applications/${applicationId}/guilds/${guildId}/commands`,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: `Bot ${token}` }),
        body: JSON.stringify({ name: 'browse', type: 1, description: '瀏覽日記日期' }),
      }),
    );
    expect(result).toMatchObject({ environment, applicationId, guildId, command: 'browse', dryRun: false });
    expect(JSON.stringify(result)).not.toContain(token);
  });

  it.each([
    ['--command', 'record'], ['--env', 'test', '--command'], ['--env', 'test', '--command', 'other'],
    ['--env', 'test', '--command', 'record', '--command', 'ping'],
    ['--env', 'test', '--command', 'record', '--dry-run', '--dry-run'],
  ])('rejects ambiguous record arguments: %j', async (...args) => {
    await expect(runRegistration(args, env)).rejects.toThrow('參數');
    expect(http).not.toHaveBeenCalled();
  });

  it.each(['ping', 'record'])('supplies DiscordBot User-Agent when registering %s', async (command) => {
    await runRegistration(['--env', 'test', '--command', command], env);
    const init = http.mock.calls[0]![1];
    expect(new Headers(init?.headers).get('User-Agent')).toMatch(/^DiscordBot \(https:\/\/github\.com\/oscar940327\/diary, 2\.0\.0\)$/);
  });

  it.each([
    ['test', '111111111111111111', '333333333333333333', 'fake-test-token'],
    ['production', '222222222222222222', '444444444444444444', 'fake-production-token'],
  ])('registers /read with a required date string only in the selected %s guild', async (environment, app, guild, token) => {
    const result = await runRegistration(['--env', environment, '--command', 'read'], env);
    expect(http).toHaveBeenCalledExactlyOnceWith(
      `https://discord.com/api/v10/applications/${app}/guilds/${guild}/commands`,
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: `Bot ${token}` }) }),
    );
    expect(JSON.stringify(result)).not.toContain(token);
    expect(JSON.parse(String(http.mock.calls[0]![1]?.body))).toMatchObject({
      name: 'read', type: 1, options: [{ type: 3, name: 'date', required: true }],
    });
  });

  it('does not reveal tokens from failed record registrations', async () => {
    http.mockResolvedValue(new Response(env.DISCORD_TEST_BOT_TOKEN, { status: 403 }));
    const responseError = await runRegistration(['--env', 'test', '--command', 'record'], env).catch(String);
    expect(responseError).toContain('403');
    expect(responseError).not.toContain(env.DISCORD_TEST_BOT_TOKEN);
    http.mockRejectedValue(new Error(env.DISCORD_TEST_BOT_TOKEN));
    const networkError = await runRegistration(['--env', 'test', '--command', 'record'], env).catch(String);
    expect(networkError).toContain('註冊失敗');
    expect(networkError).not.toContain(env.DISCORD_TEST_BOT_TOKEN);
  });
});
