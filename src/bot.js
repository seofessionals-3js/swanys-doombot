import { join } from 'node:path';
import { ApplicationCommandOptionType, escapeMarkdown, MessageFlags, MessageType } from 'discord.js';
import { audioTitle, findAudio, listAudio, matchAudio, soundId, soundPage } from './files.js';
import { card, plainName, ROLE_PREFIX } from './feed.js';
import { PROJECTS } from './projects.js';
import { logError } from './rules.js';
import { Notice } from './voice.js';

const CHAT_CHANNEL = 'ask-the-bot';
const MAX_QUESTION = 1000;
const text = (name, description, more) => ({ type: ApplicationCommandOptionType.String, name, description, ...more });

/** Connects Discord events with the parts. `ask` and `voice` are undefined when they are switched off. */
export function createBot({ config, status, project, ask, voice, folder }) {
  const sounds = join(folder, 'sounds');
  const music = join(folder, 'music');

  const commands = [
    { name: 'status', description: 'Show what is waiting in bee-hive-oss', options: [text('repo', 'Only this project, e.g. darkcomb', { maxLength: 100 })] },
    { name: 'project', description: 'What is this project? Explained in plain words', options: [text('name', 'Project', { required: true, choices: PROJECTS.map(({ key, name }) => ({ name, value: key })) })] },
  ];
  if (ask) commands.push({ name: 'ask', description: 'Ask the AI a question', options: [text('question', 'Your question', { required: true, maxLength: MAX_QUESTION })] });
  if (voice)
    commands.push(
      { name: 'sounds', description: 'Show the soundboard' },
      { name: 'play', description: 'Play a song in your voice channel', options: [text('name', 'Song', { required: true, autocomplete: true })] },
      { name: 'stop', description: 'Stop the sound and leave the voice channel' },
    );

  const voiceChannelOf = (interaction) => {
    const channel = interaction.member?.voice?.channel;
    if (!channel) throw new Notice('Join a voice channel first.');
    return channel;
  };

  const handlers = {
    async status(interaction) {
      await interaction.deferReply();
      await interaction.editReply(await status(interaction.options.getString('repo')?.trim()));
    },
    async project(interaction) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await interaction.editReply(await project(interaction.options.getString('name'), interaction.locale === 'de'));
    },
    async ask(interaction) {
      await interaction.deferReply();
      const [first, ...more] = await ask(interaction.channelId, interaction.user.id, interaction.options.getString('question'));
      await interaction.editReply(first);
      for (const part of more) await interaction.followUp(part);
    },
    sounds: (interaction) => interaction.reply(soundPage(listAudio(sounds))),
    async play(interaction) {
      const file = findAudio(listAudio(music), interaction.options.getString('name'));
      if (!file) throw new Notice("I can't find that song. Start typing after /play to see the list.");
      const channel = voiceChannelOf(interaction);
      await interaction.deferReply();
      const now = await voice.playMusic(channel, join(music, file));
      await interaction.editReply(`${now ? 'Playing' : 'Added to the queue:'} **${escapeMarkdown(audioTitle(file)).slice(0, 500)}**`);
    },
    async stop(interaction) {
      voice.leave();
      await interaction.reply('Stopped.');
    },
  };

  /** Notification roles only: the name must carry the prefix, so no other role can ever be handed out. */
  async function toggleRole(interaction) {
    const role = interaction.guild.roles.cache.get(interaction.customId.slice(5));
    if (!role?.name.startsWith(ROLE_PREFIX)) throw new Notice('This role is gone.');
    const has = interaction.member.roles.cache.has(role.id);
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await interaction.member.roles[has ? 'remove' : 'add'](role);
    const name = role.name.slice(ROLE_PREFIX.length);
    await interaction.editReply(has ? `Done, no more pings for **${name}**.` : `You will be pinged for **${name}**. Press again to stop.`);
  }

  async function onButton(interaction) {
    if (interaction.customId.startsWith('role:')) return toggleRole(interaction);
    if (!voice) throw new Notice('The soundboard is switched off right now.');
    const files = listAudio(sounds);
    if (interaction.customId.startsWith('page:')) return interaction.update(soundPage(files, Number(interaction.customId.slice(5))));
    const file = files.find((name) => soundId(name) === interaction.customId);
    if (!file) throw new Notice('This sound is gone. Use /sounds to get a fresh list.');
    const channel = voiceChannelOf(interaction);
    await interaction.deferUpdate();
    await voice.playSound(channel, join(sounds, file));
  }

  async function onInteraction(interaction) {
    if (interaction.guildId !== config.guildId) return;
    try {
      if (interaction.isAutocomplete()) {
        const titles = matchAudio(listAudio(music), interaction.options.getFocused()).map((file) => audioTitle(file).slice(0, 100).toWellFormed());
        await interaction.respond(titles.slice(0, 25).map((title) => ({ name: title, value: title })));
      } else if (interaction.isButton()) await onButton(interaction);
      else if (interaction.isChatInputCommand()) await handlers[interaction.commandName]?.(interaction);
    } catch (error) {
      if (!(error instanceof Notice)) logError('Befehl', error);
      if (!interaction.isRepliable()) return;
      const content = error instanceof Notice ? error.message : 'Something went wrong. Please try again.';
      const privately = { content, flags: MessageFlags.Ephemeral };
      const answer = !interaction.deferred ? interaction.reply(privately) : interaction.isButton() ? interaction.followUp(privately) : interaction.editReply(content);
      await answer.catch((failed) => logError('Antwort', failed));
    }
  }

  /** Discord's own "just joined" message is the signal, so the bot needs no access to the member list. */
  async function welcome(message) {
    const link = (name) => message.guild.channels.cache.find((channel) => plainName(channel) === name) ?? `#${name}`;
    await message.channel.send(card({
      image: 'new-member',
      face: message.author.displayAvatarURL(),
      body: `# Welcome, ${message.author}!\nStart in ${link('welcome')}, pick your projects in ${link('pick-your-projects')} and tell us what you like to build.`,
      mentions: { users: [message.author.id] },
    })).catch((error) => logError('Begrüßung', error));
  }

  /** Answers messages that mention the bot in the chat thread or in #ask-the-bot. Discord sends their text without a privileged intent. */
  async function onMessage(message) {
    if (message.guildId === config.guildId && message.type === MessageType.UserJoin) return welcome(message);
    const me = message.client.user.id;
    const here = message.channelId === config.chatThreadId || plainName(message.channel) === CHAT_CHANNEL;
    if (!ask || !here || message.author.bot || message.webhookId || !message.mentions.users.has(me)) return;
    try {
      const question = message.content.replaceAll(`<@${me}>`, '').trim().slice(0, MAX_QUESTION).toWellFormed();
      if (!question) return void (await message.reply('Hi! Mention me together with your question.'));
      message.channel.sendTyping().catch(() => {});
      const [first, ...more] = await ask(message.channelId, message.author.id, question);
      await message.reply(first);
      for (const part of more) await message.channel.send(part);
    } catch (error) {
      logError('Chat', error);
    }
  }

  return { commands, onInteraction, onMessage };
}
