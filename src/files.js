import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { ButtonStyle, ComponentType } from 'discord.js';

const AUDIO = /\.(mp3|wav|ogg|opus|flac|m4a)$/i;
const PER_PAGE = 20; // Discord allows 5 rows of 5 buttons, the last row is for the arrows

export function listAudio(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isFile() && AUDIO.test(entry.name) && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

export const audioTitle = (file) => file.replace(AUDIO, '').trim() || file;
const plain = (text) => text.normalize('NFC').toLowerCase().trim();

/** Songs whose title contains the query. Only ever returns names from the list, so user input never becomes a path. */
export const matchAudio = (files, query) => files.filter((file) => plain(audioTitle(file)).includes(plain(query)));
export const findAudio = (files, query) =>
  files.find((file) => plain(audioTitle(file)) === plain(query)) ?? (plain(query) ? matchAudio(files, query)[0] : undefined);

/** Button ids are hashes: file names can be too long, and an index would play the wrong file after a change. */
export const soundId = (file) => `sound:${createHash('sha256').update(file).digest('hex').slice(0, 16)}`;

/** One page of the soundboard as a Discord message. */
export function soundPage(files, wanted = 0) {
  if (!files.length) return { content: 'No sounds yet. Put audio files into the `sounds` folder.', components: [] };
  const pages = Math.ceil(files.length / PER_PAGE);
  const page = Math.min(Math.max(Math.trunc(wanted) || 0, 0), pages - 1);
  const button = (customId, label, style, disabled = false) => ({ type: ComponentType.Button, customId, label, style, disabled });
  const buttons = files
    .slice(page * PER_PAGE, (page + 1) * PER_PAGE)
    .map((file) => button(soundId(file), audioTitle(file).slice(0, 80).toWellFormed(), ButtonStyle.Primary));
  const rows = [];
  while (buttons.length) rows.push(buttons.splice(0, 5));
  if (pages > 1)
    rows.push([
      button(`page:${page - 1}`, 'Back', ButtonStyle.Secondary, page === 0),
      button(`page:${page + 1}`, 'Next', ButtonStyle.Secondary, page === pages - 1),
    ]);
  return {
    content: `Soundboard${pages > 1 ? `, page ${page + 1} of ${pages}` : ''}. Join a voice channel and press a button.`,
    components: rows.map((components) => ({ type: ComponentType.ActionRow, components })),
  };
}
