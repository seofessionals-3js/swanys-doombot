import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findAudio, listAudio, matchAudio, soundId, soundPage } from '../src/files.js';

test('lists only real audio files, sorted, and survives a missing folder', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sounds-'));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const name of ['b 10.mp3', 'b 2.mp3', 'Ähm & <so>!.WAV', '.versteckt.mp3', 'notiz.txt']) writeFileSync(join(dir, name), '');
  mkdirSync(join(dir, 'ordner.mp3'));
  symlinkSync('/etc/passwd', join(dir, 'link.mp3'));
  assert.deepEqual(listAudio(dir), ['Ähm & <so>!.WAV', 'b 2.mp3', 'b 10.mp3']);
  assert.deepEqual(listAudio(join(dir, 'fehlt')), []);
});

test('a name only ever finds a file from the list', () => {
  const files = ['Intro.mp3', 'Intro 2.ogg', 'Grüße.flac'];
  assert.equal(findAudio(files, 'intro'), 'Intro.mp3');
  assert.equal(findAudio(files, 'intro 2'), 'Intro 2.ogg');
  assert.equal(findAudio(files, 'gru\u0308ße'), 'Grüße.flac');
  for (const evil of ['../.env', '..', '/etc/passwd', 'Intro.mp3/../../x', '', '  ']) assert.equal(findAudio(files, evil), undefined, evil);
  assert.deepEqual(matchAudio(files, 'INT'), ['Intro.mp3', 'Intro 2.ogg']);
});

test('soundboard pages fit the Discord limits', () => {
  const files = Array.from({ length: 45 }, (_, i) => `${i} ${'😀 lang '.repeat(30)}.mp3`);
  const seen = [];
  for (const page of [0, 1, 2]) {
    const { components } = soundPage(files, page);
    assert.ok(components.length <= 5 && components.every((row) => row.components.length <= 5));
    const buttons = components.flatMap((row) => row.components);
    assert.ok(buttons.every((b) => b.customId.length <= 100 && b.label.length <= 80 && b.label.isWellFormed()));
    assert.equal(new Set(buttons.map((b) => b.customId)).size, buttons.length);
    seen.push(...buttons.filter((b) => b.customId.startsWith('sound:')).map((b) => b.customId));
  }
  assert.deepEqual(seen, files.map(soundId));
  const arrows = (page) => soundPage(files, page).components.at(-1).components.map((b) => b.disabled);
  assert.deepEqual([arrows(0), arrows(1), arrows(2)], [[true, false], [false, false], [false, true]]);
  for (const odd of [99, -3, NaN]) assert.ok(soundPage(files, odd).components.length);
  assert.equal(soundPage(['a.mp3']).components.length, 1);
  assert.match(soundPage([]).content, /No sounds yet/);
});
