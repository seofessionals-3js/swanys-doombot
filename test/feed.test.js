import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFeed, pairFor } from '../src/feed.js';

const T = Date.parse('2027-01-01T17:20:00Z'); // Friday, 18:20 in Berlin
const pr = (repo, number, more) => ({
  repository_url: `https://api.github.com/repos/bee-hive-oss/${repo}`, html_url: `https://github.com/bee-hive-oss/${repo}/pull/${number}`, number, title: `T${number}`,
  state: 'open', draft: false, created_at: '2027-01-01T17:15:00Z', closed_at: null, pull_request: { merged_at: null }, user: { login: 'swany', type: 'User', avatar_url: 'https://a.example/x.png' }, ...more,
});
function fakeGuild(names, old = {}) {
  const parents = { 'darkcomb-updates': '🔍 DARKCOMB', 'rust-ports-updates': '🦀 RUST PORTS' };
  const sent = [];
  const channels = names.map((name) => ({
    name: parents[name] ? '📡┃updates' : `📰┃${name}`, parent: { name: parents[name] ?? '📰 NEWS' }, isSendable: () => true, client: { user: { id: 'me' } },
    messages: { fetch: async () => new Map((old[name] ?? []).map((m, i) => [i, { author: { id: 'me' }, createdTimestamp: T - 60_000, components: m }])) },
    send: async (value) => { sent.push([name, value]); (old[name] ??= []).push(value.components); },
  }));
  const cache = Object.assign(channels, {});
  cache.filter = (check) => { const list = [...channels].filter((c) => check(c)); return { values: () => list }; };
  const role = { id: 'r1', name: '🔔 darkcomb', toString: () => '<@&r1>' };
  return { sent, guild: { channels: { cache }, roles: { cache: [role] } } };
}
const search = (items) => async (query) => (query.startsWith('is:issue') ? { items: [] } : { items, total_count: items.length });

test('every repository lands in its channel pair', () => {
  assert.deepEqual(['ed-rs', 'cursor-private-git', 'beehive-oss-site', 'darkcomb'].map(pairFor), ['rust-ports', 'the-hive', 'website', 'darkcomb']);
});

test('tells each pull request once, also after a restart', async () => {
  const items = [pr('darkcomb', 1), pr('darkcomb', 2, { title: 'Crash in sort' }), pr('ed-rs', 3, { state: 'closed', closed_at: '2027-01-01T17:16:00Z', pull_request: { merged_at: '2027-01-01T17:16:00Z' } }), pr('new-thing', 4), pr('darkcomb', 5, { draft: true }), pr('darkcomb', 6, { created_at: '2026-12-01T00:00:00Z' })];
  const old = {};
  const { guild, sent } = fakeGuild(['darkcomb-updates', 'rust-ports-updates', 'daily-digest'], old);
  const make = () => createFeed({ search: search(items), now: () => T });
  const feed = make();
  await feed(guild);
  assert.deepEqual(sent.map(([name]) => name), ['darkcomb-updates', 'rust-ports-updates', 'daily-digest', 'daily-digest']);
  const [fresh, merged, , weekly] = sent.map(([, value]) => JSON.stringify(value));
  assert.match(fresh, /2 pull requests \*\*new\*\*.*title hidden/);
  assert.ok(!fresh.includes('pull/5') && !fresh.includes('pull/6') && !fresh.includes('Crash'));
  assert.deepEqual(sent[0][1].allowedMentions, { parse: [], roles: ['r1'] });
  assert.match(merged, /merged\.gif/);
  assert.match(weekly, /The week in the hive.*Busiest bees.*swany/);
  await feed(guild);
  const before = sent.length;
  await make()(guild);
  assert.ok(!sent.slice(before).some(([name]) => name.endsWith('-updates')));
  assert.equal(sent.filter(([, value]) => JSON.stringify(value).includes('week in the hive')).length, 1);
});

test('the progress card is edited in place', async () => {
  let body = '# Progress 1';
  let time = T;
  const old = {};
  const edits = [];
  const { guild, sent } = fakeGuild(['progress'], old);
  const feed = createFeed({ search: search([]), now: () => time, progress: async () => body });
  await feed(guild);
  assert.equal(sent.length, 1);
  const place = guild.channels.cache[0];
  place.messages.fetch = async () => new Map([[0, { author: { id: 'me' }, createdTimestamp: T, components: old.progress[0], edit: async (value) => edits.push(value) }]]);
  time += 3_600_000;
  await feed(guild);
  body = '# Progress 2';
  await feed(guild);
  assert.equal(edits.length, 0);
  time += 3_600_000;
  await feed(guild);
  assert.deepEqual([sent.length, edits.length], [1, 1]);
});
