// Manages the list of approved guest leagues (content/guests.json).
//
//   node scripts/guests.mjs add <request code or link>    approve a sign-up
//   node scripts/guests.mjs remove <league id>            take a league down
//   node scripts/guests.mjs list
//
// A request code comes from the sign-up page at /a/ and looks like SB1.894947.3.Sharks:
// the league's ESPN id, the id of the team to star, and that team's nickname (spaces as _).
// Adding checks the league with ESPN first: it has to be viewable to the public, football,
// head-to-head points, with one-week matchups, and the team has to be in it.
// The "Approve a guest league" workflow on GitHub runs this same script.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'content', 'guests.json');
const MAX = 25; // each guest adds requests to every update; raise this knowingly
const season = process.env.ESPN_SEASON || (existsSync(join(root, '.env')) ? /^ESPN_SEASON=(\d+)/m.exec(readFileSync(join(root, '.env'), 'utf8'))?.[1] : null) || String(new Date().getFullYear());

const list = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
const save = () => writeFileSync(file, JSON.stringify(list.sort((a, b) => a.id - b.id), null, 2) + '\n');
const fail = msg => { console.error(msg); process.exit(1); };

function parseRequest(text) {
  let code = String(text ?? '').trim();
  const at = code.indexOf('add=');
  if (at >= 0) code = code.slice(at + 4).split(/[&#\s]/)[0];
  try { code = decodeURIComponent(code); } catch { /* use it as typed */ }
  const m = /^SB1\.(\d{1,10})\.(\d{1,3})\.(.+)$/.exec(code);
  if (!m) return null;
  const nick = m[3].replace(/_/g, ' ').replace(/[^A-Za-z0-9 '&-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return nick.length >= 2 ? { id: Number(m[1]), team: Number(m[2]), nick } : null;
}

const [action, arg] = process.argv.slice(2);
if (action === 'list' || !action) {
  if (!list.length) console.log('No guest leagues yet.');
  for (const g of list) console.log(`${g.id}  team ${g.team}  "${g.nick}"  added ${g.added}  https://showboaters.com/a/${g.id}/`);
} else if (action === 'remove') {
  const id = Number(String(arg ?? '').replace(/\D/g, ''));
  const i = list.findIndex(g => g.id === id);
  if (i < 0) fail(`League ${arg} is not on the list.`);
  list.splice(i, 1);
  save();
  console.log(`Removed league ${id}. Its page goes away at the next site update.`);
} else if (action === 'add') {
  const req = parseRequest(arg);
  if (!req) fail('That is not a request code. It should look like SB1.894947.3.Sharks (copy it from the sign-up page).');
  const res = await fetch(`https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leagues/${req.id}?view=mSettings&view=mTeam`, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } });
  if (res.status === 401 || res.status === 403) fail(`ESPN says league ${req.id} is private. Its commissioner has to make it viewable to the public first.`);
  if (!res.ok) fail(`ESPN has no ${season} football league ${req.id} (HTTP ${res.status}).`);
  const d = await res.json();
  if (d.settings?.scoringSettings?.scoringType !== 'H2H_POINTS') fail('Only head-to-head points leagues can be shown.');
  if (Object.values(d.settings?.scheduleSettings?.matchupPeriods ?? {}).some(p => p.length !== 1)) fail('Leagues with two-week matchups cannot be shown yet.');
  const team = (d.teams ?? []).find(t => t.id === req.team);
  if (!team) fail(`League ${req.id} has no team number ${req.team}.`);
  const old = list.find(g => g.id === req.id);
  if (!old && list.length >= MAX) fail(`There are already ${MAX} guest leagues. Remove one first, or raise MAX in scripts/guests.mjs.`);
  if (old) Object.assign(old, { team: req.team, nick: req.nick });
  else list.push({ ...req, added: new Date().toISOString().slice(0, 10) });
  save();
  console.log(`${old ? 'Updated' : 'Approved'}: ${d.settings.name} (${d.teams.length} teams), starring ${(team.name ?? '').trim()} as "the ${req.nick}". It will be at https://showboaters.com/a/${req.id}/ after the next site update.`);
} else fail('Use: add <request code>, remove <league id>, or list');
