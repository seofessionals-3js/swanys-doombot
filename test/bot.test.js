import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { soundId } from '../src/files.js';
import { createBot } from '../src/bot.js';

const config = { guildId: 'g', chatThreadId: 't' };
const folder = join(import.meta.dirname, '..');
function setup(more) {
  const played = [];
  const voice = { leave: () => played.push('leave'), playSound: async (_, file) => played.push(file), playMusic: async (_, file) => !!played.push(file) };
  return { played, bot: createBot({ config, folder, voice, ask: async (...args) => ['one', args.join('|')], status: async (repo) => `status ${repo}`, ...more }) };
}
function interaction(kind, fields) {
  const sent = [];
  const record = (name) => async (value) => {
    if (name.startsWith('defer')) i.deferred = true;
    sent.push([name, value?.content ?? value]);
  };
  const i = {
    sent, guildId: 'g', channelId: 'c', user: { id: 'u' }, member: { voice: { channel: { id: 'v' } } }, deferred: false,
    isAutocomplete: () => kind === 'autocomplete', isButton: () => kind === 'button', isChatInputCommand: () => kind === 'command', isRepliable: () => kind !== 'autocomplete',
    options: { getString: (name) => fields.values?.[name] ?? null, getFocused: () => fields.focused },
    ...Object.fromEntries(['reply', 'deferReply', 'editReply', 'followUp', 'deferUpdate', 'update', 'respond'].map((name) => [name, record(name)])),
    ...fields,
  };
  return i;
}
async function run(bot, kind, fields) {
  const i = interaction(kind, fields);
  await bot.onInteraction(i);
  return i.sent;
}

test('commands disappear with the parts that are switched off', () => {
  const names = (more) => setup(more).bot.commands.map((command) => command.name);
  assert.deepEqual(names(), ['status', 'project', 'ask', 'sounds', 'play', 'stop']);
  assert.deepEqual(names({ ask: undefined, voice: undefined }), ['status', 'project']);
});

test('commands and buttons do their job', async () => {
  const { bot, played } = setup();
  assert.deepEqual(await run(bot, 'command', { commandName: 'ask', values: { question: 'why' } }), [['deferReply', undefined], ['editReply', 'one'], ['followUp', 'c|u|why']]);
  assert.deepEqual((await run(bot, 'command', { commandName: 'status', values: { repo: 'darkcomb' } })).at(-1), ['editReply', 'status darkcomb']);
  assert.match((await run(bot, 'command', { commandName: 'sounds' }))[0][1], /Soundboard/);
  assert.deepEqual(await run(bot, 'button', { customId: soundId('ding.ogg') }), [['deferUpdate', undefined]]);
  assert.deepEqual(await run(bot, 'command', { commandName: 'play', values: { name: 'test-melody' } }), [['deferReply', undefined], ['editReply', 'Playing **test-melody**']]);
  assert.deepEqual(await run(bot, 'autocomplete', { commandName: 'play', focused: 'mel' }), [['respond', [{ name: 'test-melody', value: 'test-melody' }]]]);
  await run(bot, 'command', { commandName: 'stop' });
  assert.deepEqual(played, [join(folder, 'sounds/ding.ogg'), join(folder, 'music/test-melody.ogg'), 'leave']);
});

test('mistakes get a clear answer, other servers get none', async () => {
  const { bot, played } = setup();
  const alone = { member: { voice: { channel: null } } };
  assert.deepEqual(await run(bot, 'button', { customId: soundId('ding.ogg'), ...alone }), [['reply', 'Join a voice channel first.']]);
  assert.match((await run(bot, 'button', { customId: 'sound:gone' }))[0][1], /sound is gone/);
  assert.match((await run(bot, 'command', { commandName: 'play', values: { name: '../.env' } }))[0][1], /can't find/);
  assert.deepEqual(await run(bot, 'command', { commandName: 'stop', guildId: 'other' }), []);
  const broken = setup({ status: async () => { throw new Error('boom'); } }).bot;
  assert.deepEqual((await run(broken, 'command', { commandName: 'status' })).at(-1), ['editReply', 'Something went wrong. Please try again.']);
  assert.deepEqual(played, []);
});

test('the chat thread answers only people who mention the bot there', async () => {
  const { bot } = setup();
  const send = async (fields) => {
    const sent = [];
    const post = async (value) => sent.push(value);
    await bot.onMessage({
      client: { user: { id: '42' } }, channelId: 't', author: { id: 'u', bot: false }, mentions: { users: new Map([['42', {}]]) },
      content: '<@42> why?', reply: post, channel: { name: 'thread', send: post, sendTyping: async () => {} }, ...fields,
    });
    return sent;
  };
  assert.deepEqual(await send(), ['one', 't|u|why?']);
  assert.match((await send({ content: '<@42>' }))[0], /Mention me/);
  assert.equal((await send({ channelId: 'x', channel: { name: '🤖┃ask-the-bot', send: async () => {}, sendTyping: async () => {} } }))[0], 'one');
  for (const ignored of [{ channelId: 'x' }, { author: { id: 'b', bot: true } }, { webhookId: '1' }, { mentions: { users: new Map() } }]) assert.deepEqual(await send(ignored), []);
});

test('role buttons only hand out notification roles', async () => {
  const { bot } = setup();
  const calls = [];
  const roles = new Map([['1', { id: '1', name: '🔔 darkcomb' }], ['2', { id: '2', name: 'Mod' }]]);
  const member = { roles: { cache: new Map(), add: async (role) => calls.push(role.id) } };
  const press = (customId) => run(bot, 'button', { customId, member, guild: { roles: { cache: roles } } });
  assert.match((await press('role:1')).at(-1)[1], /pinged for \*\*darkcomb/);
  assert.match((await press('role:2'))[0][1], /gone/);
  assert.deepEqual(calls, ['1']);
});

test('new members get a welcome card', async () => {
  const { bot } = setup();
  const sent = [];
  await bot.onMessage({ guildId: 'g', type: 7, client: { user: { id: '42' } }, author: { id: 'n', toString: () => '<@n>', displayAvatarURL: () => 'https://a.example/n.png' }, guild: { channels: { cache: [] } }, channel: { send: async (value) => sent.push(value) } });
  assert.match(JSON.stringify(sent[0].components), /Welcome, <@n>!/);
  assert.deepEqual(sent[0].allowedMentions, { parse: [], users: ['n'] });
});
