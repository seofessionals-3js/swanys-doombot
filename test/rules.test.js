import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createAsk } from '../src/ask.js';
import { isPrivateTopic, PRIVATE_REPLY } from '../src/rules.js';
import { createStatus } from '../src/status.js';

const root = join(import.meta.dirname, '..');
const sources = ['index.js', ...readdirSync(join(root, 'src')).map((file) => `src/${file}`)].map((file) => [file, readFileSync(join(root, file), 'utf8')]);

test('GitHub is only read: one search address, no login, no writing request anywhere in the code', async () => {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push([url, options]);
    return Response.json({ total_count: 0, items: [] });
  };
  await createStatus({ fetch })();
  assert.equal(calls.length, 3);
  for (const [url, options] of calls) {
    assert.ok(url.startsWith('https://api.github.com/search/issues?'));
    assert.equal(options.method ?? 'GET', 'GET');
    assert.deepEqual(Object.keys(options.headers), ['accept']);
  }
  for (const [file, source] of sources) {
    assert.equal(source.match(/api\.github\.com|https?:\/\/[^'"`]*forgejo/gi)?.length ?? 0, file === 'src/status.js' ? 1 : 0, file);
    assert.doesNotMatch(source, /\bmethod\b|authorization|(github|forgejo|gh)_?token|octokit|graphql|['"`](put|patch|delete|post)['"`]/i, file);
  }
  const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.deepEqual(Object.keys(dependencies).sort(), ['@anthropic-ai/sdk', '@discordjs/voice', 'discord.js']);
  assert.doesNotMatch(readFileSync(join(root, '.env.example'), 'utf8'), /github|forgejo/i);
});

test('darkcomb security findings and crashes go to Bee in private and never reach the AI', async () => {
  for (const text of ['Darkcomb segfaults on big files', 'Sicherheitslücke in darkcomb gefunden', 'new crash in DARKCOMB?']) assert.ok(isPrivateTopic(text), text);
  for (const text of ['How do I install darkcomb?', 'Why does my game crash?']) assert.ok(!isPrivateTopic(text), text);
  const ask = createAsk({ client: { messages: { create: () => assert.fail('must not be called') } }, perUser: 1, perDay: 1 });
  assert.deepEqual(await ask('c', 'x', 'I found a heap overflow in darkcomb'), [PRIVATE_REPLY]);
});
