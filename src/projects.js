import { card } from './feed.js';
import { code, search as searchGitHub } from './status.js';
import { isPrivateTopic, logError } from './rules.js';

const GITHUB = 'https://github.com/bee-hive-oss';
const PORTS = 'ed-rs patch-rs sed-rs grep-rs gawk-rs m4-rs bc-rs gzip-rs cpio-rs tar-rs make-rs'.split(' ');

/** `key` is the project's category in Discord. Without `repos` the code is not public yet. */
export const PROJECTS = [
  { key: 'darkcomb', name: 'Darkcomb', emoji: '🔍', repos: ['darkcomb'], state: 'public, in progress',
    en: 'A bug hunter. It looks for the corners of old, trusted tools that no test ever checked, and tries things there until something breaks. Every find is a bug nobody knew about.',
    de: 'Ein Fehlerjäger. Er sucht in alten, vertrauten Programmen die Ecken, die noch nie jemand geprüft hat, und probiert dort so lange herum, bis etwas kaputtgeht. Jeder Fund ist ein Fehler, den noch keiner kannte.' },
  { key: 'unwindowed', name: 'Unwindowed', emoji: '🪟', repos: ['unwindowed'], state: 'public, early version 0.1.0',
    en: 'A moving helper from Windows to Linux. It looks at your PC and your programs, and tells you what will work on Linux and how to fix the rest.',
    de: 'Ein Umzugshelfer von Windows zu Linux. Er schaut sich deinen PC und deine Programme an und sagt dir, was unter Linux läuft und wie du den Rest hinbekommst.' },
  { key: 'rust-ports', name: 'Rust ports', emoji: '🦀', repos: PORTS, state: 'public, see the test results',
    en: 'Eleven small tools that run inside almost every Linux system, rebuilt in the safer language Rust. Like new pipes in an old house: everything works as before, but leaks become much rarer.',
    de: 'Elf kleine Werkzeuge, die in fast jedem Linux stecken, neu gebaut in der sichereren Sprache Rust. Wie neue Rohre in einem alten Haus: Alles läuft wie vorher, nur undichte Stellen werden viel seltener.' },
  { key: 'the-hive', name: 'The Hive', emoji: '🍯', repos: ['cursor-private-git'], state: 'not public yet, one helper tool is',
    en: 'The planner for a team of AI helpers. You say what you want, it turns that into small tasks and keeps everyone on track.',
    de: 'Der Planer für ein Team aus KI-Helfern. Du sagst, was du willst, er macht kleine Aufgaben daraus und hält alle auf Kurs.' },
  { key: 'website', name: 'Website', emoji: '🌐', repos: ['beehive-oss-site'], state: 'online',
    en: 'Our shop window. It shows every project and the proof that it really works.',
    de: 'Unser Schaufenster. Es zeigt alle Projekte und die Belege, dass sie wirklich funktionieren.' },
  { key: 'ci-cd', name: 'CI/CD', emoji: '✅', state: 'not public yet',
    en: 'The strict examiner. Before a change is let in, it has to pass every test, and the result is kept like a receipt.',
    de: 'Der strenge Prüfer. Bevor eine Änderung hineindarf, muss sie alle Tests bestehen, und das Ergebnis wird wie ein Kassenzettel aufgehoben.' },
  { key: 'bee-stack', name: 'Bee Stack', emoji: '🛡️', state: 'not public yet',
    en: 'Guardrails for AI that writes code: clear rules and skills, so it does good work and no nonsense.',
    de: 'Leitplanken für KI, die Code schreibt: klare Regeln und Fähigkeiten, damit sie sauber arbeitet und keinen Unsinn macht.' },
  { key: 'bot-tool-dashboard', name: 'Bot tool dashboard', emoji: '📊', state: 'not public yet',
    en: 'The control room. One window shows what every bot is doing right now.',
    de: 'Der Kontrollraum. Ein Fenster zeigt, was jeder Bot gerade macht.' },
  { key: 'lsa', name: 'LSA', emoji: '🧹', state: 'not public yet',
    en: 'It reads the diaries of AI helpers, removes private things and finds out how they can do better next time.',
    de: 'Liest die Tagebücher der KI-Helfer, entfernt Privates und findet heraus, wie sie es beim nächsten Mal besser machen.' },
  { key: 'library-of-truth', name: 'Library of Truth', emoji: '📚', state: 'not public yet',
    en: 'The rulebook. Everything the bots must know and follow is written down here, readable for people too.',
    de: 'Das Regelbuch. Hier steht alles, was die Bots wissen und einhalten müssen, auch für Menschen lesbar.' },
  { key: 'master-repo', name: 'Master repo', emoji: '🧩', state: 'not public yet', en: 'One place that ties the projects together.', de: 'Ein Ort, der die Projekte zusammenhält.' },
  { key: 'local-cloud-sync', name: 'Local to cloud sync', emoji: '☁️', state: 'not public yet', en: 'Keeps the work on your own computer and in the cloud in step.', de: 'Hält die Arbeit auf dem eigenen Rechner und in der Cloud auf demselben Stand.' },
];

const WORDS = {
  en: { github: 'On GitHub', none: 'not public yet', state: 'Status', open: 'Open right now', pr: 'pull requests', issue: 'issues', nothing: 'nothing', more: 'Newest', down: 'GitHub is not answering right now.' },
  de: { github: 'Auf GitHub', none: 'noch nicht öffentlich', state: 'Stand', open: 'Gerade offen', pr: 'Pull Requests (eingereichte Änderungen)', issue: 'Issues (gemeldete Aufgaben)', nothing: 'nichts', more: 'Die neuesten', down: 'GitHub antwortet gerade nicht.' },
};
const STATE_DE = { 'public, in progress': 'öffentlich, in Arbeit', 'public, early version 0.1.0': 'öffentlich, frühe Version 0.1.0', 'public, see the test results': 'öffentlich, siehe Testergebnisse', 'not public yet, one helper tool is': 'noch nicht öffentlich, nur ein Hilfsprogramm', online: 'online', 'not public yet': 'noch nicht öffentlich' };

/** Newest open work of a project. GitHub allows five ORs per search, so long lists are split. */
async function openWork(repos, search) {
  const parts = Array.from({ length: Math.ceil(repos.length / 5) }, (_, i) => repos.slice(i * 5, i * 5 + 5).map((repo) => `repo:bee-hive-oss/${repo}`).join(' OR '));
  const count = { pr: 0, issue: 0 };
  const items = [];
  for (const part of parts)
    for (const kind of ['pr', 'issue']) {
      const result = await search(`is:${kind} is:open (${part})`);
      count[kind] += result.total_count;
      items.push(...result.items);
    }
  return { count, newest: items.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 3) };
}

/** Returns project(key, german) -> card with a plain explanation and what is open right now. */
export function createProject({ search = searchGitHub, now = Date.now } = {}) {
  const cache = new Map();
  return async (key, german) => {
    const project = PROJECTS.find((entry) => entry.key === key);
    if (!project) return;
    const word = WORDS[german ? 'de' : 'en'];
    const lines = [`# ${project.emoji} ${project.name}`, german ? project.de : project.en, '', `**${word.state}:** ${german ? STATE_DE[project.state] : project.state}`];
    if (project.repos) {
      lines.push(`**${word.github}:** ${project.repos.map((repo) => `[${repo}](${GITHUB}/${repo})`).join(', ')}`);
      if (!cache.has(key) || now() - cache.get(key).time > 5 * 60_000) cache.set(key, { time: now(), work: openWork(project.repos, search) });
      try {
        const { count, newest } = await cache.get(key).work;
        const open = ['pr', 'issue'].filter((kind) => count[kind]).map((kind) => `${count[kind]} ${word[kind]}`).join(', ');
        lines.push(`**${word.open}:** ${open || word.nothing}`);
        if (newest.length) lines.push('', `**${word.more}:**`, ...newest.map((item) => `- [#${item.number}](${item.html_url}) ${isPrivateTopic(`${item.repository_url} ${item.title}`) ? '(title hidden)' : code(item.title)}`));
      } catch (error) {
        cache.delete(key);
        logError('Projekt', error);
        lines.push(`**${word.open}:** ${word.down}`);
      }
    } else lines.push(`**${word.github}:** ${word.none}`);
    return card({ image: key, body: lines.join('\n') });
  };
}

const STEPS = 8;
/** Full only when every test passes, and at least one square as soon as something works. */
const bar = (done, all) => {
  if (done === all) return '🟩'.repeat(STEPS);
  const filled = done ? Math.min(STEPS - 1, Math.max(1, Math.floor((done / all) * STEPS))) : 0;
  return '🟨'.repeat(filled) + '⬛'.repeat(STEPS - filled);
};

/** Reads the official test results from the badge at the top of each README. */
export async function progressText(fetch = globalThis.fetch) {
  const rows = await Promise.all(PORTS.map(async (repo) => {
    const response = await fetch(`https://raw.githubusercontent.com/bee-hive-oss/${repo}/main/README.md`, { signal: AbortSignal.timeout(10_000) });
    const [, done, all] = (response.ok && (await response.text()).match(/official_suite-(\d+)%2F(\d+)-/)) || [];
    if (!all) throw new Error(`Kein Testergebnis für ${repo}`);
    return { repo, done: Number(done), all: Number(all) };
  }));
  const sum = (field) => rows.reduce((total, row) => total + row[field], 0);
  const lines = rows.map(({ repo, done, all }) => `${bar(done, all)} **${repo}** ${done} of ${all}`);
  return '# Progress\n### 🦀 Rust ports\nHow many of the original tool\'s own tests our version passes:\n'
    + `${lines.join('\n')}\n\n**${sum('done')} of ${sum('all')}** tests pass. patch-rs is done: the original also gets 47 of 49.\n\n### Everything else\n`
    + PROJECTS.filter((entry) => entry.key !== 'rust-ports').map((entry) => `${entry.emoji} **${entry.name}** ${entry.state}`).join('\n');
}
