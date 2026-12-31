import { code, search as searchGitHub } from './status.js';
import { isPrivateTopic, logError } from './rules.js';

const IMAGES = 'https://raw.githubusercontent.com/seofessionals-3js/swanys-doombot/media/';
const REPOS = 'https://github.com/bee-hive-oss';
const OVERLAP_MS = 10 * 60_000; // GitHub's search can lag behind, double hits are dropped by `seen`
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const MAX_LINES = 10;
export const ROLE_PREFIX = '🔔 ';

const project = (item) => item.repository_url.split('/').at(-1);
const title = (item) => (isPrivateTopic(`${project(item)} ${item.title}`) ? '(title hidden)' : code(item.title));
const iso = (time) => `${new Date(time).toISOString().slice(0, 19)}Z`;
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** The project a repository belongs to. */
export const pairFor = (repo) => ({ 'cursor-private-git': 'the-hive', 'beehive-oss-site': 'website' })[repo] ?? (repo.endsWith('-rs') ? 'rust-ports' : repo.toLowerCase());

/** Channels are called „📰┃daily-digest“, the part behind the bar counts. */
export const plainName = (channel) => channel.name.split('┃').at(-1);

/** Every project is a category such as „🦀 RUST PORTS“ or „✅ CI/CD“ with its own chat, updates and ideas. */
const projectOf = (channel) => channel.parent?.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const isUpdates = (channel) => plainName(channel) === 'updates' && channel.isSendable();

/** One message with a banner, a text and link buttons (Discord components v2). */
export function card({ image, body, face, links = [], mentions = {} }) {
  const text = { type: 10, content: body };
  return {
    flags: 1 << 15,
    allowedMentions: { parse: [], ...mentions },
    components: [{
      type: 17,
      accent_color: 0xf5b82e,
      components: [
        ...(image ? [{ type: 12, items: [{ media: { url: `${IMAGES}${image}.gif` } }] }] : []),
        face ? { type: 9, components: [text], accessory: { type: 11, media: { url: face } } } : text,
        ...(links.length ? [{ type: 1, components: links.map(([label, url]) => ({ type: 2, style: 5, label, url })) }] : []),
      ],
    }],
  };
}

const lines = (items) => {
  const shown = items.slice(0, MAX_LINES).map((item) => `[#${item.number}](${item.html_url}) ${title(item)} in ${project(item)}, by ${code(item.user.login)}`);
  if (items.length > MAX_LINES) shown.push(`and ${items.length - MAX_LINES} more on GitHub`);
  return shown.join('\n');
};

const EVENTS = [
  ['merged', (item, since) => Date.parse(item.pull_request.merged_at) >= since],
  ['closed', (item, since) => !item.pull_request.merged_at && Date.parse(item.closed_at) >= since],
  ['new', (item, since) => item.state === 'open' && !item.draft && Date.parse(item.created_at) >= since],
];

/** Posts new and merged pull requests, good first issues and the Friday review. Reads GitHub without a login. */
export function createFeed({ search = searchGitHub, now = Date.now, progress = async () => '' } = {}) {
  const seen = new Set();
  let since;
  let running = false;
  let progressAt = 0;

  const channel = (guild, name) => guild.channels.cache.find((entry) => plainName(entry) === name && entry.isSendable());

  async function ownMessages(place) {
    const messages = await place.messages.fetch({ limit: 100 });
    return [...messages.values()].filter((message) => message.author.id === place.client.user.id);
  }

  /** After a restart Discord itself is the memory: newest post = last check, links in posts = already told. */
  async function start(guild) {
    let newest = 0;
    for (const place of guild.channels.cache.filter((entry) => isUpdates(entry)).values())
      for (const message of await ownMessages(place)) {
        newest = Math.max(newest, message.createdTimestamp);
        const body = JSON.stringify(message.components);
        for (const [kind] of EVENTS) if (body.includes(`**${kind}**`)) for (const [url] of body.matchAll(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g)) seen.add(`${kind} ${url}`);
      }
    since = Math.max(newest || now(), now() - DAY_MS);
  }

  async function pullRequests(guild) {
    const from = since - OVERLAP_MS;
    const checked = now();
    const { items } = await search(`is:pr updated:>=${iso(from)}`);
    const groups = new Map();
    for (const item of items)
      for (const [kind, happened] of EVENTS) {
        const key = `${kind} ${item.html_url}`;
        if (seen.has(key) || !happened(item, from)) continue;
        const pair = pairFor(project(item));
        const id = `${pair} ${kind}`;
        groups.set(id, { pair, kind, items: [...(groups.get(id)?.items ?? []), item] });
        break;
      }
    for (const { pair, kind, items: list } of groups.values()) {
      const place = guild.channels.cache.find((entry) => isUpdates(entry) && projectOf(entry) === pair) ?? channel(guild, 'daily-digest');
      if (!place) continue;
      const role = guild.roles.cache.find((entry) => entry.name === ROLE_PREFIX + pair);
      const count = plural(list.length, 'pull request');
      const head = { merged: `# ${count} **merged**\nNice work, thank you!`, new: `### ${count} **new**`, closed: `### ${count} **closed**` }[kind];
      await place.send(card({
        image: kind === 'merged' ? 'merged' : undefined,
        face: list[0].user.avatar_url,
        body: `${head}\n${lines(list)}${role && kind !== 'closed' ? `\n-# ${role}` : ''}`,
        links: [['Open on GitHub', list.length === 1 ? list[0].html_url : `${REPOS}?q=${pair === 'rust-ports' ? '-rs' : project(list[0])}`]],
        mentions: role && kind !== 'closed' ? { roles: [role.id] } : {},
      }));
      for (const item of list) seen.add(`${kind} ${item.html_url}`);
    }
    since = checked;
  }

  async function firstIssues(guild) {
    const place = channel(guild, 'good-first-issues');
    if (!place) return;
    const { items } = await search('is:issue is:open label:"good first issue"');
    if (!items.length) return;
    const told = JSON.stringify((await ownMessages(place)).map((message) => message.components));
    const fresh = items.filter((item) => !told.includes(`${item.html_url})`)).slice(0, MAX_LINES);
    if (fresh.length) await place.send(card({ body: `### ${plural(fresh.length, 'good first issue')}\n${lines(fresh)}` }));
  }

  async function weekly(guild) {
    const berlin = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(now());
    const [, day, time] = berlin.match(/^(\w+)\D+(\d\d:\d\d)$/);
    const place = channel(guild, 'daily-digest');
    if (day !== 'Fri' || time < '18:15' || !place) return;
    if ((await ownMessages(place)).some((message) => now() - message.createdTimestamp < DAY_MS && JSON.stringify(message.components).includes('# The week in the hive'))) return;
    const week = iso(now() - 7 * DAY_MS);
    const [merged, opened] = [await search(`is:pr merged:>=${week}`), await search(`is:pr created:>=${week}`)];
    if (!merged.total_count && !opened.total_count) return;
    // shortcut: counts people from the newest 100 pull requests, read more pages when a week has more.
    const people = Object.entries(Object.groupBy(opened.items.filter((item) => item.user.type !== 'Bot'), (item) => item.user.login)).sort((a, b) => b[1].length - a[1].length).slice(0, 5);
    await place.send(card({
      image: 'weekly',
      body: `# The week in the hive\n**${opened.total_count}** new pull requests, **${merged.total_count}** merged.`
        + (people.length ? `\n\n### Busiest bees\n${people.map(([name, list], i) => `${i + 1}. [${name}](https://github.com/${name}) with ${plural(list.length, 'pull request')}`).join('\n')}` : '')
        + '\n\nThank you, everyone. Have a good weekend!',
      links: [['All projects', REPOS]],
    }));
  }

  /** One card in #progress, edited in place, so it always stays at the top. */
  async function progressCard(guild) {
    const place = channel(guild, 'progress');
    if (!place || now() - progressAt < HOUR_MS) return;
    const body = await progress();
    if (!body) return;
    const [mine] = (await ownMessages(place)).filter((message) => message.components.length);
    const message = card({ image: 'progress', body });
    if (!mine) await place.send(message);
    else if (!JSON.stringify(mine.components).includes(JSON.stringify(body))) await mine.edit(message);
    progressAt = now();
  }

  return async (guild) => {
    if (running) return;
    running = true;
    try {
      if (!since) await start(guild);
      for (const part of [pullRequests, firstIssues, weekly, progressCard]) await part(guild).catch((error) => logError(`Neuigkeiten (${part.name})`, error));
    } catch (error) {
      logError('Neuigkeiten', error);
    } finally {
      running = false;
    }
  };
}
