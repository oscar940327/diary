type ChannelScope = { guildId: string; ownerId: string; readerId: string; channelId: string };
export const botId = '888888888888888888';

export function privateChannel(target: ChannelScope) {
  return {
    id: target.channelId, guild_id: target.guildId, type: 0,
    permission_overwrites: [
      { id: target.guildId, type: 0, allow: '0', deny: '1024' },
      { id: target.ownerId, type: 1, allow: '1024', deny: '0' },
      { id: target.readerId, type: 1, allow: '1024', deny: '0' },
      { id: botId, type: 1, allow: '3072', deny: '0' },
    ],
  };
}

export function privacyResponse(url: unknown, target: ChannelScope): Response | undefined {
  const api = 'https://discord.com/api/v10';
  if (url === `${api}/users/@me`) return Response.json({ id: botId, bot: true });
  if (url === `${api}/guilds/${target.guildId}`) return Response.json({ id: target.guildId, owner_id: target.ownerId });
  if (url === `${api}/guilds/${target.guildId}/roles`) {
    return Response.json([{ id: target.guildId, permissions: '0' }]);
  }
}
