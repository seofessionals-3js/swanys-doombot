import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProject, progressText, PROJECTS } from '../src/projects.js';

const item = (number, title = 'T') => ({ number, title, html_url: `https://github.com/x/${number}`, repository_url: 'https://api.github.com/repos/bee-hive-oss/darkcomb', created_at: `2027-01-0${number}` });

test('explains a project in English and German and shows open work', async () => {
  const queries = [];
  const project = createProject({ search: async (query) => { queries.push(query); return query.startsWith('is:pr') ? { total_count: 2, items: [item(1), item(2, 'Crash in sort')] } : { total_count: 0, items: [] }; } });
  const text = JSON.stringify(await project('darkcomb', true));
  assert.match(text, /Fehlerjäger.*öffentlich, in Arbeit.*2 Pull Requests.*#2.*title hidden.*#1/);
  assert.match(JSON.stringify(await project('darkcomb')), /bug hunter/);
  assert.equal(queries.length, 2);
  await project('rust-ports');
  assert.ok(queries.every((query) => query.split(' OR ').length <= 5));
  assert.match(JSON.stringify(await project('lsa', true)), /noch nicht öffentlich/);
  assert.equal(await project('nope'), undefined);
});

test('GitHub down: the explanation still comes', async () => {
  const project = createProject({ search: async () => { throw new Error('x'); } });
  assert.match(JSON.stringify(await project('unwindowed')), /moving helper.*not answering/);
});

test('the progress card uses the README badges and never guesses', async () => {
  const badge = (done, all) => async () => new Response(`[![x](https://img.shields.io/badge/official_suite-${done}%2F${all}-yellow)`);
  const text = await progressText(badge(47, 49));
  assert.match(text, /🟨🟨🟨🟨🟨🟨🟨⬛ \*\*ed-rs\*\* 47 of 49/);
  assert.match(await progressText(badge(49, 49)), /🟩🟩🟩🟩🟩🟩🟩🟩 \*\*ed-rs/);
  assert.match(await progressText(badge(0, 9)), /⬛⬛⬛⬛⬛⬛⬛⬛ \*\*ed-rs/);
  assert.ok(text.length < 3900 && PROJECTS.length === 12);
  await assert.rejects(progressText(async () => new Response('no badge')));
});
