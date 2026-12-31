import { spawn } from 'node:child_process';
import { basename } from 'node:path';
import {
  AudioPlayerStatus, createAudioPlayer, createAudioResource, entersState, joinVoiceChannel, StreamType, VoiceConnectionStatus,
} from '@discordjs/voice';
import { logError } from './rules.js';

const IDLE_MS = 5 * 60_000;
const MAX_QUEUE = 20;

/** An error whose text is meant for the person in Discord. */
export class Notice extends Error {}

/** ffmpeg turns any audio file into Opus, the format Discord wants, so no Opus package is needed. */
export function openAudio(file) {
  const ffmpeg = spawn(
    'ffmpeg',
    ['-nostdin', '-v', 'quiet', '-i', file, '-vn', '-ac', '2', '-ar', '48000', '-c:a', 'libopus', '-b:a', '96k', '-f', 'opus', 'pipe:1'],
    { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
  );
  ffmpeg.on('error', (error) => logError('ffmpeg', error));
  ffmpeg.on('exit', (exitCode) => {
    if (exitCode) console.error(`Diese Datei lässt sich nicht abspielen: ${basename(file)}`);
  });
  ffmpeg.stdout.once('close', () => ffmpeg.stdout.readableEnded || ffmpeg.kill('SIGKILL'));
  return createAudioResource(ffmpeg.stdout, { inputType: StreamType.OggOpus });
}

/** Two players share one voice connection: a sound interrupts the music, afterwards the music goes on. */
export function createVoice({ idleMs = IDLE_MS, join = joinVoiceChannel } = {}) {
  const [music, sound] = [0, 1].map(() => createAudioPlayer({ behaviors: { maxMissedFrames: 50 } }));
  let queue = [];
  let connection;
  let idleTimer;

  const isIdle = (player) => player.state.status === AudioPlayerStatus.Idle;
  const rest = () => {
    clearTimeout(idleTimer);
    if (connection && isIdle(music) && isIdle(sound)) idleTimer = setTimeout(leave, idleMs);
  };
  music.on(AudioPlayerStatus.Idle, () => (queue.length ? music.play(openAudio(queue.shift())) : rest()));
  sound.on(AudioPlayerStatus.Idle, () => {
    connection?.subscribe(music);
    rest();
  });
  for (const player of [music, sound]) player.on('error', (error) => logError('Ton', error));

  function leave() {
    const old = connection;
    connection = undefined;
    queue = [];
    music.stop(true);
    sound.stop(true);
    clearTimeout(idleTimer);
    if (old && old.state.status !== VoiceConnectionStatus.Destroyed) old.destroy();
  }

  async function connect(channel) {
    const current = connection?.joinConfig.channelId;
    if (current !== channel.id) {
      if (current && !(isIdle(music) && isIdle(sound))) throw new Notice(`I'm already playing in <#${current}>. Use /stop first.`);
      if (!channel.joinable || !channel.speakable) throw new Notice("I can't join or speak in your voice channel. It is full or I'm missing permissions.");
      const joined = join({ channelId: channel.id, guildId: channel.guild.id, adapterCreator: channel.guild.voiceAdapterCreator });
      if (joined !== connection) {
        connection = joined;
        joined.on('error', (error) => logError('Sprachkanal', error));
        joined.on(VoiceConnectionStatus.Disconnected, () => {
          // Moved to another channel: it reconnects by itself. Kicked: it does not, so clean up.
          Promise.race([VoiceConnectionStatus.Signalling, VoiceConnectionStatus.Connecting].map((s) => entersState(joined, s, 5_000)))
            .catch(() => connection === joined && leave());
        });
      }
    }
    clearTimeout(idleTimer);
    const wanted = connection;
    try {
      await entersState(wanted, VoiceConnectionStatus.Ready, 20_000);
    } catch (error) {
      logError('Sprachkanal', error);
      if (connection === wanted) leave();
    }
    if (connection !== wanted) throw new Notice("I couldn't connect to the voice channel. Please try again.");
  }

  return {
    leave,
    async playSound(channel, file) {
      await connect(channel);
      connection.subscribe(sound);
      sound.play(openAudio(file));
    },
    /** Returns true if the song starts now, false if it waits in the queue. */
    async playMusic(channel, file) {
      await connect(channel);
      if (!isIdle(music)) {
        if (queue.length >= MAX_QUEUE) throw new Notice(`The queue is full (${MAX_QUEUE} songs).`);
        queue.push(file);
        return false;
      }
      if (isIdle(sound)) connection.subscribe(music);
      music.play(openAudio(file));
      return true;
    },
    leaveIfAlone(guild) {
      const id = connection?.joinConfig.channelId;
      if (id && !guild.voiceStates.cache.some((state) => state.channelId === id && !state.member?.user.bot)) leave();
    },
  };
}
