// Aggiorna in data/forest.json ciò che fa crescere gli alberi: commit, file, ultimo commit e lingua principale.
// Testi, posizioni e oggetti restano scritti a mano. Uso: node scripts/update-forest.mjs
import { readFile, writeFile } from 'node:fs/promises';

const OWNER = 'valerio-bosco';
const API = process.env.GITHUB_API_URL || 'https://api.github.com';
const FILE = new URL('../data/forest.json', import.meta.url);
const headers = { accept: 'application/vnd.github+json', 'user-agent': 'forest-updater' };
if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function get(path) {
  const res = await fetch(API + path, { headers });
  if (!res.ok) throw new Error(`${res.status} su ${path}`);
  return { body: await res.json(), link: res.headers.get('link') || '' };
}

const forest = JSON.parse(await readFile(FILE, 'utf8'));
const before = JSON.stringify(forest);

for (const tree of forest.repos.filter((r) => !r.kind)) {
  const repo = `/repos/${OWNER}/${tree.name}`;
  const [{ body: info }, { body: latest }, count] = await Promise.all([get(repo), get(`${repo}/commits?per_page=3`), get(`${repo}/commits?per_page=1`)]);
  const { body: git } = await get(`${repo}/git/trees/${encodeURIComponent(info.default_branch)}?recursive=1`);
  const day = (c) => c.commit.committer.date.slice(0, 10);
  const last = count.link.match(/[?&]page=(\d+)>; rel="last"/);
  tree.commits = last ? Number(last[1]) : count.body.length;
  tree.files = git.tree.filter((f) => f.type === 'blob').length;
  tree.last = day(latest[0]);
  tree.log = latest.map((c) => [day(c), c.commit.message.split('\n')[0]]);
  if (info.language) tree.language = info.language;
}

// Un progetto nuovo va raccontato: qui si segnala soltanto. Le repo private non vengono mai lette.
const { body: all } = await get(`/users/${OWNER}/repos?type=owner&per_page=100`);
const known = new Set([OWNER, ...forest.repos.map((r) => r.name)].map((n) => n.toLowerCase()));
for (const r of all) if (!r.private && !r.fork && !known.has(r.name.toLowerCase())) console.log(`::notice::Manca un albero per ${r.name}`);

if (JSON.stringify(forest) !== before) { await writeFile(FILE, JSON.stringify(forest, null, 2) + '\n'); console.log('Il bosco è cresciuto.'); } else console.log('Nessun cambiamento.');
