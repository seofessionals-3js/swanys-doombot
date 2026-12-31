import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAsk, createLimits, splitText } from '../src/ask.js';

const reply = (text, stop_reason = 'end_turn') => ({ stop_reason, content: [{ type: 'text', text }] });
function fakeClaude(answer) {
  const requests = [];
  const create = async (request) => {
    requests.push(request);
    return typeof answer === 'function' ? answer(request) : answer;
  };
  return { requests, messages: { create } };
}
const make = (client, more) => createAsk({ client, perUser: 50, perDay: 100, today: () => '2026-12-31', ...more });

test('limits: per person, for everyone, and a new day starts over', () => {
  let day = 'a';
  const hit = createLimits(2, 3, () => day);
  assert.deepEqual([hit('x'), hit('x'), hit('x'), hit('y'), hit('y')], [undefined, undefined, 'user', undefined, 'day']);
  day = 'b';
  assert.equal(hit('x'), undefined);
});

test('splitText keeps short text and cuts long text at words into two messages at most', () => {
  assert.deepEqual(splitText(' hi '), ['hi']);
  assert.equal(splitText('x'.repeat(2000)).length, 1);
  const two = splitText('word '.repeat(700));
  assert.equal(two.length, 2);
  assert.equal(two.join(' '), 'word '.repeat(700).trim());
  const cut = splitText('word '.repeat(5000));
  assert.equal(cut.length, 2);
  assert.ok(cut.every((part) => part.length <= 2000) && cut[1].endsWith('word …'));
});

test('splitText closes code blocks and never breaks an emoji', () => {
  const parts = splitText(`\`\`\`js\n${'let a = 1;\n'.repeat(300)}\`\`\``);
  assert.ok(parts[0].endsWith('\n```') && parts[1].startsWith('```js\nlet'));
  assert.ok(parts.every((part) => part.length <= 2000 && part.match(/```/g).length === 2));
  for (const text of ['😀'.repeat(3000), `a${'😀'.repeat(3000)}`])
    assert.ok(splitText(text).every((part) => part.length <= 2000 && part.isWellFormed()));
});

test('ask sends no tools, a capped answer length and a short history per channel', async () => {
  const claude = fakeClaude(reply('ok'));
  const ask = make(claude);
  for (let i = 0; i < 6; i++) await ask('channel', 'x', `question ${i}`);
  await ask('other', 'x', 'elsewhere');
  const [first, last, other] = [claude.requests[0], claude.requests[5], claude.requests[6]];
  assert.deepEqual([first.model, first.max_tokens, 'tools' in first, first.messages.length], ['claude-haiku-5-5', 1000, false, 1]);
  assert.equal(last.messages.length, 7);
  assert.deepEqual(last.messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user', 'assistant', 'user']);
  assert.equal(last.messages.at(-1).content, 'question 5');
  assert.equal(other.messages.length, 1);
});

test('limits, refusals and outages get a friendly message', async () => {
  const claude = fakeClaude(reply('ok'));
  const limited = make(claude, { perUser: 1, perDay: 2 });
  await limited('c', 'x', 'a');
  assert.match((await limited('c', 'x', 'b'))[0], /your 1 questions/);
  await limited('c', 'y', 'a');
  assert.match((await limited('c', 'z', 'a'))[0], /daily limit/);
  assert.equal(claude.requests.length, 2);
  assert.match((await make(fakeClaude(reply('', 'refusal')))('c', 'x', 'a'))[0], /can't help/);
  assert.match((await make(fakeClaude(reply('half', 'max_tokens')))('c', 'x', 'a'))[0], /half …/);
  const down = make(fakeClaude(() => { throw Object.assign(new Error('overloaded'), { status: 529 }); }));
  assert.match((await down('c', 'x', 'a'))[0], /try again/);
});
