// Builds the static site (dist/index.html) from data/league.json.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'data', 'league.json'), 'utf8'));

const REG_SEASON_WEEKS = 11;
const cur = data.currentWeek;
// The first week that is not finished yet. ESPN only rolls its own week over on Tuesday,
// so a week also counts as done once every NFL game in it has ended.
const openWeek = data.currentWeekComplete ? cur + 1 : cur;
const teams = new Map(data.teams.map(t => [t.id, t]));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (Math.round(n * 10) / 10).toFixed(1);
const pts = (week, teamId) => data.weeks[week]?.[teamId]?.pts ?? 0;
const name = id => teams.get(id)?.name ?? `Team ${id}`;

// ---------- Regular season (weeks 1-11) ----------
const rec = new Map(data.teams.map(t => [t.id, { id: t.id, w: 0, l: 0, t: 0, pf: 0, pa: 0, allW: 0, allL: 0 }]));
const regGames = [];
for (const m of data.schedule) {
  if (m.week > REG_SEASON_WEEKS || m.week >= openWeek) continue;
  const hp = pts(m.week, m.home), ap = pts(m.week, m.away);
  regGames.push({ week: m.week, home: m.home, away: m.away, hp, ap });
  const h = rec.get(m.home), a = rec.get(m.away);
  h.pf += hp; h.pa += ap; a.pf += ap; a.pa += hp;
  if (hp > ap) { h.w++; a.l++; } else if (ap > hp) { a.w++; h.l++; } else { h.t++; a.t++; }
}
// "All-play": how each team would have done playing every other team every week.
for (let w = 1; w <= Math.min(REG_SEASON_WEEKS, openWeek - 1); w++) {
  for (const a of rec.values()) for (const b of rec.values()) {
    if (a.id === b.id) continue;
    if (pts(w, a.id) > pts(w, b.id)) a.allW++; else if (pts(w, a.id) < pts(w, b.id)) a.allL++;
  }
}
// Seeding: record first, total points scored as the tiebreaker.
const standings = [...rec.values()].sort((a, b) => (b.w + b.t / 2) - (a.w + a.t / 2) || b.pf - a.pf);
standings.forEach((r, i) => { r.seed = i + 1; });
const seedOf = id => rec.get(id).seed;
const regSeasonDone = openWeek > REG_SEASON_WEEKS;

// ---------- Playoff brackets ----------
// Weeks 12-14: seeds 1-4 play a double-elimination tournament for playoff seeding;
// seeds 5-12 play single elimination for the last two playoff spots.
// Weeks 15-17: six-team bracket, seeds 1 and 2 on a bye in week 15. Fixed bracket, no reseeding.
const games = [
  { id: 'T1', bracket: 'top', week: 12, a: { seed: 1 }, b: { seed: 4 }, win: 'plays for the 1 seed in week 13', lose: 'drops to the week 13 game where the loser becomes the 4 seed' },
  { id: 'T2', bracket: 'top', week: 12, a: { seed: 2 }, b: { seed: 3 }, win: 'plays for the 1 seed in week 13', lose: 'drops to the week 13 game where the loser becomes the 4 seed' },
  { id: 'T3', bracket: 'top', week: 13, title: 'For the 1 seed', a: { w: 'T1', ph: 'Winner of 1 v 4' }, b: { w: 'T2', ph: 'Winner of 2 v 3' }, win: 'takes the 1 seed, a week 14 rest and a week 15 bye', lose: 'plays in week 14 for the 2 seed' },
  { id: 'T4', bracket: 'top', week: 13, title: 'Loser is the 4 seed', a: { l: 'T1', ph: 'Loser of 1 v 4' }, b: { l: 'T2', ph: 'Loser of 2 v 3' }, win: 'plays in week 14 for the 2 seed', lose: 'is locked in as the 4 seed' },
  { id: 'T5', bracket: 'top', week: 14, title: 'For the 2 seed', a: { l: 'T3', ph: 'Loser of the 1-seed game' }, b: { w: 'T4', ph: 'Winner of the other week 13 game' }, win: 'takes the 2 seed and a week 15 bye', lose: 'is the 3 seed' },

  { id: 'P1', bracket: 'playin', week: 12, a: { seed: 5 }, b: { seed: 12 }, win: 'moves on to week 13', lose: 'is eliminated' },
  { id: 'P2', bracket: 'playin', week: 12, a: { seed: 8 }, b: { seed: 9 }, win: 'moves on to week 13', lose: 'is eliminated' },
  { id: 'P3', bracket: 'playin', week: 12, a: { seed: 6 }, b: { seed: 11 }, win: 'moves on to week 13', lose: 'is eliminated' },
  { id: 'P4', bracket: 'playin', week: 12, a: { seed: 7 }, b: { seed: 10 }, win: 'moves on to week 13', lose: 'is eliminated' },
  { id: 'P5', bracket: 'playin', week: 13, title: 'Winner makes the playoffs', a: { w: 'P1', ph: 'Winner of 5 v 12' }, b: { w: 'P2', ph: 'Winner of 8 v 9' }, win: 'clinches a playoff spot', lose: 'is eliminated' },
  { id: 'P6', bracket: 'playin', week: 13, title: 'Winner makes the playoffs', a: { w: 'P3', ph: 'Winner of 6 v 11' }, b: { w: 'P4', ph: 'Winner of 7 v 10' }, win: 'clinches a playoff spot', lose: 'is eliminated' },
  { id: 'P7', bracket: 'playin', week: 14, title: 'For the 5 seed', a: { w: 'P5', ph: 'Week 13 winner' }, b: { w: 'P6', ph: 'Week 13 winner' }, win: 'is the 5 seed', lose: 'is the 6 seed' },

  { id: 'F1', bracket: 'final', week: 15, a: { l: 'T4', ps: 4, ph: '4 seed' }, b: { w: 'P7', ps: 5, ph: '5 seed' }, win: 'faces the 1 seed in the semifinals', lose: 'is eliminated' },
  { id: 'F2', bracket: 'final', week: 15, a: { l: 'T5', ps: 3, ph: '3 seed' }, b: { l: 'P7', ps: 6, ph: '6 seed' }, win: 'faces the 2 seed in the semifinals', lose: 'is eliminated' },
  { id: 'F3', bracket: 'final', week: 16, title: 'Semifinal', a: { w: 'T3', ps: 1, ph: '1 seed' }, b: { w: 'F1', ph: 'Winner of 4 v 5' }, win: 'plays for the championship', lose: 'is eliminated' },
  { id: 'F4', bracket: 'final', week: 16, title: 'Semifinal', a: { w: 'T5', ps: 2, ph: '2 seed' }, b: { w: 'F2', ph: 'Winner of 3 v 6' }, win: 'plays for the championship', lose: 'is eliminated' },
  { id: 'F5', bracket: 'final', week: 17, title: 'Championship', a: { w: 'F3', ph: 'Semifinal winner' }, b: { w: 'F4', ph: 'Semifinal winner' }, win: 'is the league champion', lose: 'finishes second' },
];
const byId = new Map(games.map(g => [g.id, g]));
const playoffSeed = new Map(); // teamId -> seed in the final six-team bracket
const eliminated = new Map(); // teamId -> week knocked out
let champion = null;

function resolveSlot(slot) {
  if (!regSeasonDone) return null;
  if (slot.seed) return standings[slot.seed - 1].id;
  const src = byId.get(slot.w ?? slot.l);
  return (slot.w ? src.winner : src.loser) ?? null;
}
for (const g of games) {
  g.aTeam = resolveSlot(g.a);
  g.bTeam = resolveSlot(g.b);
  g.ready = g.aTeam != null && g.bTeam != null;
  g.status = 'upcoming';
  if (!g.ready) continue;
  g.aPts = pts(g.week, g.aTeam);
  g.bPts = pts(g.week, g.bTeam);
  if (g.week < openWeek) g.status = 'final';
  else if (g.week === openWeek && (g.aPts > 0 || g.bPts > 0)) g.status = 'live';
  if (g.status === 'final') {
    // A tie goes to the better regular-season seed (flagged on the page).
    g.tie = g.aPts === g.bPts;
    const aWins = g.tie ? seedOf(g.aTeam) < seedOf(g.bTeam) : g.aPts > g.bPts;
    g.winner = aWins ? g.aTeam : g.bTeam;
    g.loser = aWins ? g.bTeam : g.aTeam;
    if (g.lose === 'is eliminated') eliminated.set(g.loser, g.week);
    if (g.id === 'T3') playoffSeed.set(g.winner, 1);
    if (g.id === 'T4') playoffSeed.set(g.loser, 4);
    if (g.id === 'T5') { playoffSeed.set(g.winner, 2); playoffSeed.set(g.loser, 3); }
    if (g.id === 'P7') { playoffSeed.set(g.winner, 5); playoffSeed.set(g.loser, 6); }
    if (g.id === 'F5') champion = g.winner;
  }
}
const clinched = new Set();
for (const s of standings.slice(0, 4)) if (regSeasonDone) clinched.add(s.id);
for (const id of ['P5', 'P6']) if (byId.get(id).winner) clinched.add(byId.get(id).winner);

function teamStatus(id) {
  if (!regSeasonDone) return { cls: '', text: 'Regular season' };
  if (champion === id) return { cls: 'good', text: 'Champion' };
  if (eliminated.has(id)) return { cls: 'out', text: `Eliminated in week ${eliminated.get(id)}` };
  if (playoffSeed.has(id)) return { cls: 'good', text: `Playoff ${playoffSeed.get(id)} seed` };
  if (clinched.has(id)) return { cls: 'good', text: seedOf(id) <= 4 ? 'In the playoffs, playing for seeding' : 'Clinched a playoff spot' };
  return { cls: 'warn', text: 'Alive in the play-in' };
}

// ---------- HTML pieces ----------
const logo = t => t.logo
  ? `<img class="logo" src="${esc(t.logo.replace(/^http:/, 'https:'))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'logo logo-fallback',textContent:'${esc(t.abbrev.slice(0, 4)).replace(/\\/g, '')}'}))">`
  : `<span class="logo logo-fallback">${esc(t.abbrev.slice(0, 4))}</span>`;

const statusChip = g => g.status === 'final' ? '<span class="chip chip-final">Final</span>'
  : g.status === 'live' ? '<span class="chip chip-live">In progress</span>'
  : `<span class="chip">Week ${g.week}</span>`;

function teamRow(g, side) {
  const id = side === 'a' ? g.aTeam : g.bTeam;
  const slot = g[side];
  if (id == null) return `<div class="row tbd"><span class="seed">${slot.ps ?? ''}</span><span class="tname">${esc(slot.ph ?? 'To be decided')}</span><span class="score"></span></div>`;
  const score = side === 'a' ? g.aPts : g.bPts;
  const other = side === 'a' ? g.bPts : g.aPts;
  const cls = g.status === 'final' ? (g.winner === id ? 'won' : 'lost') : g.status === 'live' && score > other ? 'leading' : '';
  const seed = slot.ps ?? playoffSeedForDisplay(g, id);
  return `<div class="row ${cls}"><span class="seed">${seed}</span>${logo(teams.get(id))}<span class="tname">${esc(name(id))}</span><span class="score">${g.status === 'upcoming' ? '' : fmt(score)}</span></div>`;
}
function playoffSeedForDisplay(g, id) {
  return g.bracket === 'final' ? (playoffSeed.get(id) ?? seedOf(id)) : seedOf(id);
}
function gameCard(g) {
  return `<div class="game ${g.status}">
    <div class="game-head"><span>${esc(g.title ?? '')}</span>${statusChip(g)}</div>
    ${teamRow(g, 'a')}${teamRow(g, 'b')}
    ${g.tie ? '<div class="note">Tied — higher seed advances</div>' : ''}
  </div>`;
}
function bracket(key, weeksList, extra = {}) {
  return `<div class="bracket">${weeksList.map(w => {
    const gs = games.filter(g => g.bracket === key && g.week === w);
    return `<div class="round"><h4>Week ${w}${w === openWeek ? ` <span class="now">${cur === openWeek ? 'now' : 'next'}</span>` : ''}</h4>${gs.map(gameCard).join('')}${extra[w] ?? ''}</div>`;
  }).join('')}</div>`;
}
const byeCard = (label, teamId, seed) => `<div class="game bye"><div class="game-head"><span>${esc(label)}</span><span class="chip">Bye</span></div>
  <div class="row ${teamId != null ? '' : 'tbd'}"><span class="seed">${seed}</span>${teamId != null ? logo(teams.get(teamId)) : ''}<span class="tname">${esc(teamId != null ? name(teamId) : `${seed} seed`)}</span><span class="score"></span></div></div>`;

// ---------- This week's stories ----------
const SLOT = { 0: 'QB', 2: 'RB', 4: 'WR', 6: 'TE', 16: 'D/ST', 17: 'K', 23: 'FLEX' };
const SLOT_ORDER = [0, 2, 4, 6, 23, 16, 17];
const isStarter = p => p.slot !== 20 && p.slot !== 21;
const lineupOf = (week, id) => data.weeks[week]?.[id]?.lineup ?? [];
const starters = (week, id) => lineupOf(week, id).filter(isStarter).sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));

function story(g) {
  const aLead = g.aPts >= g.bPts;
  const [w, l, wp, lp] = aLead ? [g.aTeam, g.bTeam, g.aPts, g.bPts] : [g.bTeam, g.aTeam, g.bPts, g.aPts];
  const margin = wp - lp;
  const upset = seedOf(w) > seedOf(l);
  const top = starters(g.week, w).sort((x, y) => y.pts - x.pts)[0];
  const W = `<b>${esc(name(w))}</b>`, L = `<b>${esc(name(l))}</b>`;
  let line;
  if (g.status === 'final') {
    const verb = margin >= 40 ? 'flattened' : margin >= 20 ? 'handled' : margin < 5 ? 'squeaked past' : 'beat';
    line = `${W} ${verb} ${L} ${fmt(wp)}–${fmt(lp)}${upset ? `, a ${seedOf(w)}-over-${seedOf(l)} upset` : ''}. ${esc(name(w))} ${g.win}; ${esc(name(l))} ${g.lose}.`;
  } else {
    const verb = margin >= 40 ? 'is running away from' : margin >= 20 ? 'has a comfortable lead on' : margin < 5 ? 'is barely ahead of' : 'leads';
    line = `${W} ${verb} ${L} ${fmt(wp)}–${fmt(lp)}${upset ? ` — the ${seedOf(w)} seed is on course to knock off the ${seedOf(l)} seed` : ''}. If it holds, ${esc(name(w))} ${g.win} and ${esc(name(l))} ${g.lose}.`;
  }
  if (top && top.pts > 0) line += ` <span class="muted">Top starter: ${esc(top.name)}, ${fmt(top.pts)}.</span>`;
  return line;
}
function lineupTable(week, id) {
  const st = starters(week, id);
  const bench = lineupOf(week, id).filter(p => p.slot === 20).reduce((s, p) => s + p.pts, 0);
  return `<div class="lineup"><h5>${esc(name(id))}</h5><table>${st.map(p => `<tr><td class="slot">${SLOT[p.slot] ?? ''}</td><td>${esc(p.name)}</td><td class="num">${fmt(p.pts)}</td></tr>`).join('')}
    <tr class="bench"><td class="slot">BN</td><td>Left on the bench</td><td class="num">${fmt(bench)}</td></tr></table></div>`;
}
function weekGame(g) {
  const label = { top: 'Seeding tournament', playin: 'Play-in', final: 'Playoffs' }[g.bracket];
  return `<article class="matchup">
    <div class="matchup-head"><span class="tag tag-${g.bracket}">${label}${g.title ? ' · ' + esc(g.title) : ''}</span>${statusChip(g)}</div>
    ${teamRow(g, 'a')}${teamRow(g, 'b')}
    <p class="story">${g.status === 'upcoming' ? `Winner ${g.win}; loser ${g.lose}.` : story(g)}</p>
    ${g.status === 'upcoming' ? '' : `<details><summary>Starting lineups</summary><div class="lineups">${lineupTable(g.week, g.aTeam)}${lineupTable(g.week, g.bTeam)}</div></details>`}
  </article>`;
}

// The week to feature: the current one, capped at the championship week.
const featureWeek = Math.min(cur, 17);
const weekGames = games.filter(g => g.week === featureWeek && g.ready);
const weekTeams = new Set(weekGames.flatMap(g => [g.aTeam, g.bTeam]));
const idle = regSeasonDone ? data.teams.filter(t => !weekTeams.has(t.id)) : [];
const idleBye = idle.filter(t => !eliminated.has(t.id));
const idleOut = idle.filter(t => eliminated.has(t.id));
const weekLive = weekGames.some(g => g.status === 'live');
const weekFinal = weekGames.length > 0 && weekGames.every(g => g.status === 'final');
// Once the featured week is final, preview the games it set up.
const nextWeek = featureWeek + 1;
const nextGames = weekFinal && nextWeek <= 17 ? games.filter(g => g.week === nextWeek) : [];
const nextTeams = new Set(nextGames.flatMap(g => [g.aTeam, g.bTeam]));
const nextBye = nextGames.length ? data.teams.filter(t => !nextTeams.has(t.id) && !eliminated.has(t.id)) : [];

// Regular-season games shown instead of brackets while weeks 1-11 are still being played.
const regWeekGames = !regSeasonDone ? data.schedule.filter(m => m.week === cur) : [];
const out = [...eliminated.keys()];

// ---------- Season numbers (regular season) ----------
const teamWeeks = [];
for (let w = 1; w <= Math.min(REG_SEASON_WEEKS, openWeek - 1); w++) for (const t of data.teams) teamWeeks.push({ week: w, id: t.id, pts: pts(w, t.id) });
const hi = [...teamWeeks].sort((a, b) => b.pts - a.pts)[0];
const lo = [...teamWeeks].sort((a, b) => a.pts - b.pts)[0];
const blowout = [...regGames].sort((a, b) => Math.abs(b.hp - b.ap) - Math.abs(a.hp - a.ap))[0];
const nailbiter = [...regGames].sort((a, b) => Math.abs(a.hp - a.ap) - Math.abs(b.hp - b.ap))[0];
const gamesPlayed = Math.min(REG_SEASON_WEEKS, openWeek - 1);
for (const r of rec.values()) {
  const allPct = r.allW + r.allL ? r.allW / (r.allW + r.allL) : 0;
  r.luck = (r.w + r.t / 2) - allPct * gamesPlayed;
}
const lucky = [...rec.values()].sort((a, b) => b.luck - a.luck)[0];
const unlucky = [...rec.values()].sort((a, b) => a.luck - b.luck)[0];
const playerGames = [];
for (let w = 1; w <= Math.min(cur, 17); w++) for (const t of data.teams) for (const p of starters(w, t.id)) playerGames.push({ ...p, week: w, teamId: t.id });
const bestPlayer = playerGames.sort((a, b) => b.pts - a.pts)[0];
const winnerOf = g => (g.hp >= g.ap ? [g.home, g.away, g.hp, g.ap] : [g.away, g.home, g.ap, g.hp]);

const facts = [];
if (hi) facts.push(['Highest score', fmt(hi.pts), `${name(hi.id)}, week ${hi.week}`]);
if (lo) facts.push(['Lowest score', fmt(lo.pts), `${name(lo.id)}, week ${lo.week}`]);
if (blowout) { const [w, l, a, b] = winnerOf(blowout); facts.push(['Biggest blowout', `${fmt(a - b)} pts`, `${name(w)} over ${name(l)}, week ${blowout.week}`]); }
if (nailbiter) { const [w, l, a, b] = winnerOf(nailbiter); facts.push(['Closest game', `${fmt(a - b)} pts`, `${name(w)} over ${name(l)}, week ${nailbiter.week}`]); }
if (bestPlayer) facts.push(['Best single game', fmt(bestPlayer.pts), `${bestPlayer.name} for ${name(bestPlayer.teamId)}, week ${bestPlayer.week}`]);
if (lucky && gamesPlayed) facts.push(['Luckiest team', `+${fmt(lucky.luck)} wins`, `${name(lucky.id)} won more than their scoring deserved`]);
if (unlucky && gamesPlayed) facts.push(['Unluckiest team', `${fmt(unlucky.luck)} wins`, `${name(unlucky.id)} scored better than their record shows`]);

// ---------- Roster moves ----------
const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
const moves = [...data.transactions].sort((a, b) => b.date - a.date).slice(0, 14).map(t => {
  let text;
  if (t.type === 'TRADE_ACCEPT') {
    const sides = new Map();
    for (const i of t.items) { if (!sides.has(i.to)) sides.set(i.to, []); sides.get(i.to).push(i.player); }
    text = 'Trade: ' + [...sides].map(([to, ps]) => `<b>${esc(name(to))}</b> get ${esc(ps.join(', '))}`).join('; ');
  } else {
    const adds = t.items.filter(i => i.type === 'ADD').map(i => i.player);
    const drops = t.items.filter(i => i.type === 'DROP').map(i => i.player);
    text = `<b>${esc(name(t.teamId))}</b> ${adds.length ? `added ${esc(adds.join(', '))}` : ''}${adds.length && drops.length ? ' and ' : ''}${drops.length ? `dropped ${esc(drops.join(', '))}` : ''}`;
  }
  return `<li><time>${dateFmt.format(new Date(t.date))}</time><span>${text}</span></li>`;
});

// ---------- Page ----------
const updated = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short' }).format(new Date(data.fetchedAt));
const phase = !regSeasonDone ? `Week ${cur} of the regular season`
  : champion ? `${name(champion)} are the ${data.season} champions`
  : featureWeek <= 14 ? `Week ${featureWeek}: seeding tournament and play-in, round ${featureWeek - 11} of 3`
  : featureWeek === 15 ? 'Week 15: playoff quarterfinals' : featureWeek === 16 ? 'Week 16: playoff semifinals' : 'Week 17: the championship';

const aliveCount = data.teams.length - eliminated.size;
const lede = !regSeasonDone ? ''
  : champion ? `<b>${esc(name(champion))}</b> won it all.`
  : `${aliveCount} of ${data.teams.length} teams are still alive. ${eliminated.size ? `Out so far: ${out.map(id => esc(name(id))).join(', ')}.` : weekLive ? 'Four teams go home when this week goes final.' : 'Nobody has been eliminated yet.'}`;

const one = byId.get('T3').winner, two = byId.get('T5').winner;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Downtown Degenerates</title>
<meta name="description" content="Scores, brackets and standings for the Downtown Degenerates fantasy football league.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--bg:#0c1116;--panel:#151c24;--panel2:#1b242e;--line:#27323e;--text:#e8edf2;--muted:#8d9aa8;--accent:#f5b83d;--good:#4cc38a;--bad:#e5645b;--live:#ff5d5d;--top:#f5b83d;--playin:#5aa9e6;--final:#b98cf2}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 Inter,system-ui,-apple-system,Segoe UI,sans-serif}
h1,h2,h3,h4{font-family:"Barlow Condensed",Inter,sans-serif;text-transform:uppercase;letter-spacing:.02em;margin:0;line-height:1.05}
a{color:inherit}
.wrap{max-width:1120px;margin:0 auto;padding:0 16px}
header.hero{border-bottom:1px solid var(--line);background:linear-gradient(180deg,#18212b,#0c1116)}
.hero .wrap{padding-top:36px;padding-bottom:28px}
.kicker{color:var(--accent);font-weight:700;font-size:12px;letter-spacing:.14em;text-transform:uppercase}
h1{font-size:clamp(44px,9vw,84px);font-weight:800;margin-top:6px}
.phase{font-size:18px;font-weight:600;margin-top:10px}
.lede{color:var(--muted);margin:6px 0 0;max-width:70ch}
.updated{color:var(--muted);font-size:12px;margin-top:14px}
nav{position:sticky;top:0;z-index:5;background:rgba(12,17,22,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
nav .wrap{display:flex;gap:20px;overflow-x:auto;white-space:nowrap}
nav a{padding:12px 0;text-decoration:none;color:var(--muted);font-weight:600;font-size:13px;text-transform:uppercase;letter-spacing:.06em}
nav a:hover{color:var(--text)}
section{padding:36px 0 8px}
h2{font-size:34px;font-weight:800}
.sub{color:var(--muted);margin:6px 0 18px;max-width:75ch}
h3{font-size:22px;font-weight:700;margin:26px 0 4px;display:flex;align-items:center;gap:10px}
h3::before{content:"";width:10px;height:10px;border-radius:2px;background:var(--c,var(--accent))}
h4{font-size:15px;color:var(--muted);font-weight:700;margin-bottom:8px}
.now{color:var(--live);font-size:11px;letter-spacing:.1em;margin-left:4px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px}
.matchup,.game{background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden}
.matchup-head,.game-head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);background:var(--panel2);min-height:34px}
.tag-top{color:var(--top)}.tag-playin{color:var(--playin)}.tag-final{color:var(--final)}
.chip{border:1px solid var(--line);border-radius:99px;padding:1px 8px;font-size:10px;color:var(--muted);white-space:nowrap}
.chip-live{color:var(--live);border-color:var(--live)}
.chip-final{color:var(--text)}
.row{display:flex;align-items:center;gap:10px;padding:9px 12px;border-top:1px solid var(--line)}
.row .seed{width:18px;text-align:center;color:var(--muted);font-size:12px;font-weight:700;flex:none}
.row .tname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.row .score{font-variant-numeric:tabular-nums;font-weight:700;font-size:16px}
.row.won .tname,.row.leading .tname{color:#fff}
.row.won .score,.row.leading .score{color:var(--accent)}
.row.lost{opacity:.5}
.row.tbd .tname{color:var(--muted);font-weight:500;font-style:italic}
.logo{width:26px;height:26px;border-radius:50%;object-fit:cover;background:#fff1;flex:none}
.logo-fallback{display:inline-flex;align-items:center;justify-content:center;font-size:8px;font-weight:700;color:var(--muted)}
.story{margin:0;padding:10px 12px 12px;border-top:1px solid var(--line);font-size:14px;color:#c9d2db}
.muted{color:var(--muted)}
.note{padding:6px 12px;font-size:12px;color:var(--muted);border-top:1px solid var(--line)}
details{border-top:1px solid var(--line)}
summary{cursor:pointer;padding:9px 12px;font-size:12px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:.06em}
.lineups{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:0 12px 12px}
.lineup h5{margin:0 0 4px;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lineup table{width:100%;border-collapse:collapse;font-size:12px}
.lineup td{padding:2px 0;border:0}
.lineup .slot{color:var(--muted);width:34px;font-size:10px}
.lineup .bench td{color:var(--muted);padding-top:5px}
.num{text-align:right;font-variant-numeric:tabular-nums}
.idle{margin-top:14px;color:var(--muted);font-size:14px}
.idle b{color:var(--text)}
.bracket{display:grid;grid-template-columns:repeat(3,minmax(240px,1fr));gap:14px;overflow-x:auto;padding-bottom:6px}
.round{display:flex;flex-direction:column;gap:10px;justify-content:flex-start}
.game.upcoming,.game.bye{background:transparent}
.rules{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px}
.rule{background:var(--panel);border:1px solid var(--line);border-left:3px solid var(--c);border-radius:10px;padding:14px 16px}
.rule h4{color:var(--text);font-size:18px;margin-bottom:6px}
.rule p{margin:0;color:#c9d2db;font-size:14px}
.tablewrap{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
table.standings{width:100%;border-collapse:collapse;min-width:640px}
.standings th{font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);text-align:left;padding:10px 12px;background:var(--panel2)}
.standings td{padding:9px 12px;border-top:1px solid var(--line);font-variant-numeric:tabular-nums}
.standings .team{display:flex;align-items:center;gap:10px;font-weight:600}
.standings tr.cut td{border-top:2px solid var(--accent)}
.st{font-size:12px;font-weight:600}.st.good{color:var(--good)}.st.out{color:var(--bad)}.st.warn{color:var(--playin)}
.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.fact{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.fact .k{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);font-weight:700}
.fact .v{font-family:"Barlow Condensed",sans-serif;font-size:36px;font-weight:800;color:var(--accent);line-height:1.1}
.fact .d{font-size:13px;color:#c9d2db}
ul.moves{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
.moves li{display:flex;gap:14px;padding:9px 14px;border-top:1px solid var(--line);font-size:14px}
.moves li:first-child{border-top:0}
.moves time{color:var(--muted);width:52px;flex:none;font-size:12px;padding-top:2px}
footer{color:var(--muted);font-size:12px;padding:36px 0 48px}
@media(max-width:560px){.lineups{grid-template-columns:1fr}.grid{grid-template-columns:1fr}h2{font-size:28px}}
</style>
</head>
<body>
<header class="hero"><div class="wrap">
  <div class="kicker">${esc(String(data.season))} season · fantasy football</div>
  <h1>Downtown Degenerates</h1>
  <div class="phase">${esc(phase)}</div>
  ${lede ? `<p class="lede">${lede}</p>` : ''}
  <div class="updated">Updated ${esc(updated)}</div>
</div></header>
<nav><div class="wrap"><a href="#week">This week</a><a href="#brackets">Brackets</a><a href="#format">How it works</a><a href="#standings">Standings</a><a href="#numbers">Season numbers</a><a href="#moves">Roster moves</a></div></nav>
<main class="wrap">

<section id="week">
  <h2>Week ${featureWeek}</h2>
  <p class="sub">${weekFinal ? 'All games are final. ESPN can still nudge a score with stat corrections later in the week.' : weekLive ? 'Scores are live and can still change until the week goes final.' : 'Games have not started yet.'}</p>
  ${regSeasonDone ? `<div class="grid">${weekGames.map(weekGame).join('')}</div>
  ${idleBye.length ? `<p class="idle">Not playing this week: ${idleBye.map(t => `<b>${esc(t.name)}</b>`).join(', ')}.</p>` : ''}
  ${idleOut.length ? `<p class="idle">Season over: ${idleOut.map(t => esc(t.name)).join(', ')}.</p>` : ''}
  ${nextGames.length ? `<h3 style="margin-top:34px">Up next · week ${nextWeek}</h3><p class="sub">The matchups this week's results set up.</p>
  <div class="grid">${nextGames.map(weekGame).join('')}</div>
  ${nextBye.length ? `<p class="idle">Not playing in week ${nextWeek}: ${nextBye.map(t => `<b>${esc(t.name)}</b>`).join(', ')}.</p>` : ''}` : ''}`
  : `<div class="grid">${regWeekGames.map(m => `<article class="matchup"><div class="matchup-head"><span>Regular season</span></div>
      <div class="row"><span class="seed">${seedOf(m.home)}</span>${logo(teams.get(m.home))}<span class="tname">${esc(name(m.home))}</span><span class="score">${fmt(pts(cur, m.home))}</span></div>
      <div class="row"><span class="seed">${seedOf(m.away)}</span>${logo(teams.get(m.away))}<span class="tname">${esc(name(m.away))}</span><span class="score">${fmt(pts(cur, m.away))}</span></div></article>`).join('')}</div>`}
</section>

<section id="brackets">
  <h2>The brackets</h2>
  <p class="sub">Numbers beside each team are seeds. Weeks 12–14 use regular-season seeds; the final bracket uses the seeds earned in those three weeks.</p>
  <h3 style="--c:var(--top)">Seeding tournament · top 4</h3>
  <p class="sub">All four are already in the playoffs. They are playing for the 1 and 2 seeds, which come with a week 15 bye.</p>
  ${bracket('top', [12, 13, 14], { 14: byeCard('1 seed rests', one ?? null, 1) })}
  <h3 style="--c:var(--playin)">Play-in · seeds 5–12</h3>
  <p class="sub">Single elimination for the last two playoff spots. Win twice and you are in; the week 14 game only decides who is the 5 seed and who is the 6.</p>
  ${bracket('playin', [12, 13, 14])}
  <h3 style="--c:var(--final)">The playoffs · weeks 15–17</h3>
  <p class="sub">Six teams, fixed bracket, no reseeding.</p>
  ${bracket('final', [15, 16, 17], { 15: byeCard('Bye', one ?? null, 1) + byeCard('Bye', two ?? null, 2) })}
</section>

<section id="format">
  <h2>How it works</h2>
  <p class="sub">The league plays a format ESPN doesn't track, so this site keeps the brackets.</p>
  <div class="rules">
    <div class="rule" style="--c:var(--muted)"><h4>Weeks 1–11</h4><p>Everyone plays everyone exactly once. Seeds are set by record, with total points scored as the tiebreaker.</p></div>
    <div class="rule" style="--c:var(--top)"><h4>Weeks 12–14 · top 4</h4><p>A double-elimination tournament for seeding. Win twice and you are the 1 seed. The week 14 winner is the 2 seed and the loser is the 3 seed. Lose twice by week 13 and you are the 4 seed.</p></div>
    <div class="rule" style="--c:var(--playin)"><h4>Weeks 12–14 · bottom 8</h4><p>Single elimination. The two teams left after week 13 take the last playoff spots, then play in week 14 for the 5 seed.</p></div>
    <div class="rule" style="--c:var(--final)"><h4>Weeks 15–17</h4><p>Week 15: 4 v 5 and 3 v 6, with the 1 and 2 seeds on a bye. Week 16: the 1 seed plays the 4 v 5 winner and the 2 seed plays the 3 v 6 winner. Week 17: the championship.</p></div>
  </div>
</section>

<section id="standings">
  <h2>Regular season standings</h2>
  <p class="sub">${regSeasonDone ? 'Final after week 11. The line marks the cut between the seeding tournament and the play-in.' : `Through week ${cur - 1}.`}</p>
  <div class="tablewrap"><table class="standings">
    <thead><tr><th>Seed</th><th>Team</th><th>Record</th><th class="num">Points for</th><th class="num">Points against</th><th>All-play</th><th>Now</th></tr></thead>
    <tbody>${standings.map(r => { const s = teamStatus(r.id); return `<tr class="${r.seed === 5 ? 'cut' : ''}"><td>${r.seed}</td><td><span class="team">${logo(teams.get(r.id))}${esc(name(r.id))}</span></td><td>${r.w}-${r.l}${r.t ? '-' + r.t : ''}</td><td class="num">${fmt(r.pf)}</td><td class="num">${fmt(r.pa)}</td><td>${r.allW}-${r.allL}</td><td><span class="st ${s.cls}">${esc(s.text)}</span></td></tr>`; }).join('')}</tbody>
  </table></div>
  <p class="sub" style="margin-top:10px">All-play is each team's record if it had played every other team every week, which strips out schedule luck.</p>
</section>

<section id="numbers">
  <h2>Season numbers</h2>
  <p class="sub">From the regular season, weeks 1–${gamesPlayed}. Best single game counts starters only and includes the playoffs.</p>
  <div class="facts">${facts.map(([k, v, d]) => `<div class="fact"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="d">${esc(d)}</div></div>`).join('')}</div>
</section>

<section id="moves">
  <h2>Roster moves</h2>
  <p class="sub">The latest adds, drops and trades.</p>
  <ul class="moves">${moves.join('')}</ul>
</section>

</main>
<footer><div class="wrap">Data from ESPN Fantasy Football. Brackets are calculated by this site from weekly scores.</div></footer>
</body>
</html>
`;

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'index.html'), html);
console.log(`Built dist/index.html (${(html.length / 1024).toFixed(0)} KB) — week ${cur}, ${eliminated.size} eliminated, ${weekGames.length} games this week`);
