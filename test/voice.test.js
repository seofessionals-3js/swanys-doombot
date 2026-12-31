import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { test } from 'node:test';
import { createVoice, openAudio } from '../src/voice.js';

const ding = join(import.meta.dirname, '../sounds/ding.ogg');
const melody = join(import.meta.dirname, '../music/test-melody.ogg');

/** Stands in for a Discord voice connection and collects the Opus packets. */
class FakeConnection extends EventEmitter {
  state = { status: 'ready' };
  packets = [];
  players = [];
  constructor(channelId) {
    super();
    this.joinConfig = { channelId };
  }
  subscribe(player) {
    this.subscription?.unsubscribe();
    this.players.push(player);
    this.subscription = player.subscribe(this);
  }
  onSubscriptionRemoved() {}
  prepareAudioPacket(packet) { this.packets.push(packet); }
  dispatchAudio() {}
  setSpeaking() {}
  destroy() {
    this.subscription?.unsubscribe();
    this.state = { status: 'destroyed' };
    this.emit('destroyed');
  }
}
const channel = (id) => ({ id, joinable: true, speakable: true, guild: { id: 'g' } });
function setup(options) {
  const connections = [];
  const voice = createVoice({ ...options, join: ({ channelId }) => connections[connections.push(new FakeConnection(channelId)) - 1] });
  return { voice, connections };
}
// The first five bits of an Opus packet name the mode, these are the ones with 20 ms per packet.
const isOpus20ms = (packet) => [13, 15, 19, 23, 27, 31].includes(packet[0] >> 3);

test('a real file becomes 20 ms Opus packets of the right total length', async () => {
  const stream = openAudio(ding).playStream;
  const packets = await stream.toArray();
  assert.ok(packets.length >= 58 && packets.length <= 63, `${packets.length} packets for 1.2 s`);
  assert.ok(packets.every(isOpus20ms));
});

test('a sound interrupts the music, the music goes on, and the bot leaves after the quiet time', async () => {
  const { voice, connections } = setup({ idleMs: 100 });
  assert.equal(await voice.playMusic(channel('a'), melody), true);
  assert.equal(await voice.playMusic(channel('a'), ding), false);
  await wait(300);
  await voice.playSound(channel('a'), ding);
  const [connection] = connections;
  const [music, sound] = connection.players;
  assert.notEqual(music, sound);
  await wait(300);
  assert.deepEqual([music.state.status, sound.state.status], ['autopaused', 'playing']);
  await assert.rejects(voice.playSound(channel('b'), ding), /already playing in <#a>/);
  await once(sound, 'idle');
  await wait(100);
  assert.equal(music.state.status, 'playing');
  music.stop(true); // next song from the queue, then quiet
  await once(connection, 'destroyed');
  assert.ok(connection.packets.length > 100);
});

test('a broken file does not crash the bot, an empty channel makes it leave', async () => {
  const { voice, connections } = setup({ idleMs: 60_000 });
  await voice.playSound(channel('a'), join(import.meta.dirname, '../package.json'));
  await wait(300);
  assert.equal(connections[0].players[0].state.status, 'idle');
  const guild = (states) => ({ voiceStates: { cache: states } });
  voice.leaveIfAlone(guild([{ channelId: 'a', member: { user: { bot: false } } }]));
  assert.equal(connections[0].state.status, 'ready');
  voice.leaveIfAlone(guild([{ channelId: 'a', member: { user: { bot: true } } }, { channelId: 'b', member: null }]));
  assert.equal(connections[0].state.status, 'destroyed');
});

test('missing permissions give a clear message', async () => {
  const { voice, connections } = setup();
  await assert.rejects(voice.playSound({ ...channel('a'), speakable: false }, ding), /can't join or speak/);
  assert.equal(connections.length, 0);
});
