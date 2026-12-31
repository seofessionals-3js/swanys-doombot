import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { createAsk } from './src/ask.js';
import { createBot } from './src/bot.js';
import { pickGuild, readConfig } from './src/config.js';
import { createFeed } from './src/feed.js';
import { createProject, progressText } from './src/projects.js';
import { logError } from './src/rules.js';
import { createStatus } from './src/status.js';
import { createVoice } from './src/voice.js';

const folder = import.meta.dirname;
const envFile = join(folder, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const encoders = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8', windowsHide: true }).stdout;
const { config, errors, notes } = readConfig(process.env, encoders?.includes('libopus') ?? false);
for (const note of notes) console.warn(`Hinweis: ${note}`);
if (errors.length) {
  console.error(`Der Bot startet nicht. Bitte in der Datei .env ändern:\n- ${errors.join('\n- ')}`);
  process.exit(1);
}

const voice = config.sound ? createVoice() : undefined;
const ask = config.anthropicKey
  ? createAsk({ ...config, client: new Anthropic({ apiKey: config.anthropicKey, timeout: 30_000, maxRetries: 1 }) })
  : undefined;
const bot = createBot({ config, status: createStatus(), project: createProject(), ask, voice, folder });

const feed = createFeed({ progress: progressText });
const FEED_MS = 5 * 60_000;

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildVoiceStates],
  allowedMentions: { parse: [], repliedUser: false }, // the bot never pings anyone
});
client.on(Events.Error, (error) => logError('Discord', error));
// After a network problem discord.js reconnects by itself. This is for good, and the bot would end without a word.
client.on(Events.ShardDisconnect, ({ code }) => {
  console.error(`Discord hat den Bot abgemeldet (Code ${code}). ${code === 4004 ? 'Der Token gilt nicht mehr. Bitte den neuen in .env eintragen.' : 'Bitte neu starten.'}`);
  process.exit(1);
});
client.on(Events.InteractionCreate, bot.onInteraction);
client.on(Events.MessageCreate, bot.onMessage);
client.on(Events.VoiceStateUpdate, (_, state) => voice?.leaveIfAlone(state.guild));

client.once(Events.ClientReady, async () => {
  try {
    const guild = pickGuild(client.guilds.cache, config.guildId);
    config.guildId = guild.id;
    await guild.commands.set(bot.commands);
    if (ask && config.chatThreadId && !(await client.channels.fetch(config.chatThreadId).catch(() => null)))
      console.warn('Hinweis: Den Thread aus CHAT_THREAD_ID sieht der Bot nicht. Bitte ID und Rechte prüfen.');
    feed(guild);
    setInterval(feed, FEED_MS, guild);
    console.log(`Der Bot läuft als ${client.user.tag}. Befehle: ${bot.commands.map((command) => `/${command.name}`).join(' ')}`);
  } catch (error) {
    logError('Start', error);
    process.exit(1);
  }
});

client.login(config.token).catch((error) => {
  if (error.code === 'TokenInvalid') console.error('DISCORD_TOKEN stimmt nicht. Bitte im Entwicklerportal einen neuen Token erzeugen.');
  else logError('Discord ist nicht erreichbar', error);
  process.exit(1);
});
