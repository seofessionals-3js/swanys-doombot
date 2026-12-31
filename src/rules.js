// FIXED RULE: this bot reads and posts, nothing else. It never approves, labels, merges or starts anything,
// it has no GitHub or Forgejo login, and /ask has no tools. test/rules.test.js guards this.

const SENSITIVE =
  /crash|segfault|panic|overflow|use.after.free|memory (leak|corruption)|fuzz|vuln|exploit|\bcve\b|security|zero.?day|absturz|abstürz|sicherheit|lücke|schwachstelle/i;

export const PRIVATE_REPLY =
  'Security findings and new crashes in darkcomb do not belong in a public channel. Please send Bee a private message instead.';

/** Security findings and new crashes in darkcomb must never show up in a public channel. */
export const isPrivateTopic = (text) => /darkcomb/i.test(text) && SENSITIVE.test(text);

/** Only code and message: whole error objects can carry request details such as interaction tokens. */
export const logError = (where, error) =>
  console.error(`${where}: ${error.code ?? error.status ?? error.name} ${error.message}`);
