import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickGuild, readConfig } from '../src/config.js';

const good = { DISCORD_TOKEN: 'abc.def.ghi', GUILD_ID: '123456789012345678', ANTHROPIC_API_KEY: 'key', CHAT_THREAD_ID: '123456789012345679' };

test('complete settings start without complaints', () => {
  const { config, errors, notes } = readConfig(good, true);
  assert.deepEqual([errors, notes], [[], []]);
  assert.deepEqual([config.perUser, config.perDay, config.sound], [20, 100, true]);
});

test('missing required settings stop the start, optional ones only switch parts off', () => {
  const empty = readConfig({ DISCORD_TOKEN: ' ' }, false);
  assert.equal(empty.errors.length, 1);
  assert.match(empty.errors.join(), /DISCORD_TOKEN fehlt/);
  assert.match(readConfig({ ...good, ANTHROPIC_API_KEY: 'HIER_DEN_SCHLUESSEL' }, true).notes.join(), /ohne \/ask/);
  assert.match(empty.notes.join(), /ohne \/ask.*ohne Soundboard/s);
  assert.match(readConfig({ ...good, CHAT_THREAD_ID: '' }, true).notes.join(), /CHAT_THREAD_ID fehlt/);
});

test('wrong values are reported without repeating them', () => {
  const { errors } = readConfig(
    { ...good, DISCORD_TOKEN: 'geheim\nwert', GUILD_ID: 'mein server', ASK_PER_DAY: '-5', ASK_PER_USER_PER_DAY: '1.5' }, true);
  assert.equal(errors.length, 4);
  assert.doesNotMatch(errors.join(), /geheim|mein server/);
});

test('without GUILD_ID the only server is used, never a guess', () => {
  const one = new Map([['a', { id: 'a' }]]);
  const two = new Map([...one, ['b', { id: 'b' }]]);
  assert.equal(pickGuild(one).id, 'a');
  assert.equal(pickGuild(two, 'b').id, 'b');
  assert.throws(() => pickGuild(two), /auf 2 Servern.*GUILD_ID/);
  assert.throws(() => pickGuild(new Map()), /erst einladen/);
  assert.throws(() => pickGuild(one, 'b'), /nicht auf dem Server/);
});
