import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStatus } from '../src/status.js';

const item = (repo, number, title, pr = true) => ({
  repository_url: `https://api.github.com/repos/bee-hive-oss/${repo}`,
  html_url: `https://github.com/bee-hive-oss/${repo}/${pr ? 'pull' : 'issues'}/${number}`,
  number, title, ...(pr && { pull_request: {} }),
});
function fakeGitHub({ failing = [], waiting = [], merged = [] }) {
  const queries = [];
  const fetch = async (url) => {
    const q = new URL(url).searchParams.get('q');
    queries.push(q);
    return Response.json({ items: q.includes('status:failure') ? failing : q.includes('merged:') ? merged : waiting });
  };
  return { queries, fetch };
}

test('groups by project, joins labels, hides markup in titles and uses quiet links', async () => {
  const bad = item('unwindowed', 2, 'Hi `@everyone` [x](https://evil.example)');
  const github = fakeGitHub({ failing: [bad], waiting: [item('darkcomb', 1, 'Odd files'), bad, item('darkcomb', 7, 'Crash in sort', false)], merged: [item('ed-rs', 5, 'Sync')] });
  const status = createStatus({ fetch: github.fetch, now: () => Date.parse('2026-12-31T01:00:00Z') });
  const text = await status();
  assert.match(text, /\*\*darkcomb\*\*\n- waiting: PR #1 `Odd files` <https:\/\/github\.com\/bee-hive-oss\/darkcomb\/pull\/1>/);
  assert.match(text, /- check failed, waiting: PR #2 `Hi @everyone \[x\]\(https:\/\/evil\.example\)` </);
  assert.match(text, /- waiting: Issue #7 \(title hidden\) </);
  assert.match(text, /- merged: PR #5 `Sync`/);
  assert.ok(github.queries.includes('org:bee-hive-oss is:pr merged:>=2026-12-30T01:00:00Z'));
  const one = await status('Darkcomb');
  assert.ok(one.includes('Odd files') && !one.includes('unwindowed'));
  assert.match(await status('nope`'), /Nothing waiting.* in `nope`/);
});

test('asks GitHub again only after five minutes', async () => {
  let time = 0;
  const github = fakeGitHub({});
  const status = createStatus({ fetch: github.fetch, now: () => time });
  await Promise.all([status(), status('darkcomb')]);
  time = 299_999;
  await status();
  assert.equal(github.queries.length, 3);
  time = 300_000;
  await status();
  assert.equal(github.queries.length, 6);
});

test('stays below 2000 characters and says how much is missing', async () => {
  const waiting = Array.from({ length: 60 }, (_, i) => item(`project-${i % 9}`, i, 'A very long title '.repeat(9)));
  const text = await createStatus({ fetch: fakeGitHub({ waiting }).fetch })();
  const shown = text.match(/^- /gm).length;
  assert.ok(text.length < 2000 && shown > 5);
  assert.ok(text.endsWith(`… and ${60 - shown} more on GitHub.`));
});

test('a list cut off by GitHub never reads as nothing waiting', async () => {
  const items = Array.from({ length: 100 }, (_, i) => item('tar-rs', i, `Fix ${i}`));
  const status = createStatus({ fetch: async () => Response.json({ total_count: 180, items }) });
  const text = await status('sed-rs');
  assert.match(text, /only a part of the list/);
  assert.match(text, /Nothing found for `sed-rs` in that part/);
  assert.match(await status(), /… and at least \d+ more on GitHub\.$/);
});

test('an outage gives a clear message and is not remembered', async () => {
  let up = false;
  const fetch = async () => (up ? Response.json({ items: [] }) : new Response('rate limit', { status: 403 }));
  const status = createStatus({ fetch });
  assert.match(await status(), /GitHub isn't answering/);
  up = true;
  assert.match(await status(), /Nothing waiting/);
});
