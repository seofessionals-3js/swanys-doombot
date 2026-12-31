import { isPrivateTopic, logError } from './rules.js';

const ORG = 'bee-hive-oss';
const CACHE_MS = 5 * 60_000; // without a login GitHub allows only a few searches per minute
const DAY_MS = 24 * 60 * 60_000;
const MAX_LENGTH = 1900;

export const code = (text) => `\`${text.replace(/[`\s]+/g, ' ').trim().slice(0, 70).toWellFormed()}\``;

/** Builds one Discord message: grouped by project, newest state of each issue or pull request on one line. */
export function formatStatus({ failing, waiting, merged }, checkedAt, repo) {
  const entries = new Map();
  for (const [label, result] of [['check failed', failing], ['waiting', waiting], ['merged', merged]]) {
    for (const item of result.items) {
      const project = item.repository_url.split('/').at(-1);
      if (repo && project.toLowerCase() !== repo.toLowerCase()) continue;
      const entry = entries.get(item.html_url) ?? { item, project, labels: [] };
      entry.labels.push(label);
      entries.set(item.html_url, entry);
    }
  }
  // One search gives at most 100 entries, total_count says how many there are.
  const partial = [failing, waiting, merged].some((result) => result.incomplete_results || result.total_count > result.items.length);
  let text = `**${ORG}** (checked <t:${Math.floor(checkedAt / 1000)}:R>${partial ? ', GitHub sent only a part of the list' : ''})`;
  if (!entries.size && partial) return `${text}\nNothing found${repo ? ` for ${code(repo)}` : ''} in that part. Please look on GitHub.`;
  if (!entries.size) return `${text}\nNothing waiting, no failed checks, nothing merged in the last 24 hours${repo ? ` in ${code(repo)}` : ''}.`;

  let shown = 0;
  for (const [project, list] of Object.entries(Object.groupBy(entries.values(), (entry) => entry.project))) {
    let heading = `\n**${project}**`;
    for (const { item, labels } of list) {
      const title = isPrivateTopic(`${project} ${item.title}`) ? '(title hidden)' : code(item.title);
      const line = `${heading}\n- ${labels.join(', ')}: ${item.pull_request ? 'PR' : 'Issue'} #${item.number} ${title} <${item.html_url}>`;
      if (text.length + line.length > MAX_LENGTH) return `${text}\n… and ${partial ? 'at least ' : ''}${entries.size - shown} more on GitHub.`;
      text += line;
      heading = '';
      shown++;
    }
  }
  return text;
}

/** Public search only: no login, no write access. */
export async function search(query, fetch = globalThis.fetch) {
  const params = new URLSearchParams({ q: `org:${ORG} ${query}`, per_page: '100', advanced_search: 'true' });
  const response = await fetch(`https://api.github.com/search/issues?${params}`, {
    headers: { accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`GitHub antwortet mit ${response.status}`);
  return response.json();
}

/** Returns status(repo?) -> one message.*/
export function createStatus({ fetch = globalThis.fetch, now = Date.now } = {}) {
  let cache;

  async function load() {
    const since = `${new Date(now() - DAY_MS).toISOString().slice(0, 19)}Z`;
    const [failing, waiting, merged] = await Promise.all([
      search('is:pr is:open status:failure', fetch),
      search('is:open (is:issue OR is:pr) -label:accepted -label:"ok-to-test"', fetch),
      search(`is:pr merged:>=${since}`, fetch),
    ]);
    return { failing, waiting, merged };
  }

  return async (repo) => {
    if (!cache || now() - cache.time >= CACHE_MS) cache = { time: now(), data: load() };
    const { time, data } = cache;
    try {
      return formatStatus(await data, time, repo);
    } catch (error) {
      cache = undefined;
      logError('GitHub-Status', error);
      return "GitHub isn't answering right now. Please try again in a minute.";
    }
  };
}
