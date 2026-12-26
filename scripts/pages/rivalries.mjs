// Rivalries: all-time head-to-head records between today's teams, from the saved past
// seasons (content/history/) plus this season's games. Teams are followed by owner and
// shown under their current names.
// House rule: the Boaters' record is reported accurately and described generously.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc, fmt, numberWord, cap } from '../lib/core.mjs';

const clientJs = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'rivalry.client.js'), 'utf8');

export function rivalryPage({ m, ctx, u, subShell, hash }) {
  const { data, name, isHero, heroId: HERO, standings } = m;
  const seasons = ctx.history?.seasons ?? [];
  if (!seasons.length) {
    return subShell('rivalries', { title: 'Rivalries', h1: 'Rivalries', flag: 'All-time', lede: '', description: `${ctx.league} rivalries.`, body: '<section><h2>No <em>history</em> yet</h2><p class="sub">Past seasons have not been loaded.</p></section>' });
  }
  // Every game ever played, as [year, week, team a, team b, a's points, b's points, kind].
  // Team 0 is an owner who has left the league. kind: 0 regular season, 1 playoff bracket,
  // 2 consolation, 3 seeding tournament or play-in.
  const all = [];
  for (const s of seasons) for (const [week, a, b, ap, bp, kind] of s.games) all.push([s.year, week, a, b, ap, bp, kind]);
  for (const g of ctx.games.filter(x => x.status === 'final')) all.push([data.season, g.week, g.aTeam, g.bTeam, g.aPts, g.bPts, g.kind ?? 0]);

  const totals = new Map(data.teams.map(t => [t.id, { id: t.id, w: 0, l: 0, t: 0, pf: 0, g: 0, pw: 0, pl: 0, years: new Set() }]));
  const pairs = new Map();
  for (const [year, week, a, b, ap, bp, kind] of all) {
    for (const [id, mine, theirs] of [[a, ap, bp], [b, bp, ap]]) {
      const t = totals.get(id);
      if (!t) continue;
      t.g++; t.pf += mine; t.years.add(year);
      if (mine > theirs) { t.w++; if (kind === 1) t.pw++; } else if (mine < theirs) { t.l++; if (kind === 1) t.pl++; } else t.t++;
    }
    if (!totals.has(a) || !totals.has(b) || a === b) continue;
    const [lo, hi, lp, hp] = a < b ? [a, b, ap, bp] : [b, a, bp, ap];
    const k = `${lo}-${hi}`;
    if (!pairs.has(k)) pairs.set(k, { lo, hi, games: [] });
    pairs.get(k).games.push([year, week, lp, hp, kind]);
  }
  for (const p of pairs.values()) {
    p.games.sort((x, y) => y[0] - x[0] || y[1] - x[1]);
    p.loW = p.games.filter(g => g[2] > g[3]).length;
    p.hiW = p.games.filter(g => g[3] > g[2]).length;
    p.playoff = p.games.filter(g => g[4] === 1).length;
  }
  // A pair's record from one team's side.
  const vs = (a, b) => {
    const p = pairs.get(a < b ? `${a}-${b}` : `${b}-${a}`);
    if (!p) return null;
    return a < b ? { w: p.loW, l: p.hiW, p } : { w: p.hiW, l: p.loW, p };
  };
  const first = Math.min(...seasons.map(s => s.year));
  const titles = new Map();
  for (const s of seasons) if (s.champion) titles.set(s.champion, (titles.get(s.champion) ?? 0) + 1);
  if (ctx.champion != null) titles.set(ctx.champion, (titles.get(ctx.champion) ?? 0) + 1);

  // ---------- The Boaters against everyone ----------
  const SPIN = {
    ahead: ['Ownership, with paperwork.', '{opp} has been paying rent in this series since {year}.', 'A rivalry in the sense that a hammer has a rivalry with a nail.', 'The Boaters lead, and have been polite about it.', 'Some call it a series. The Boaters call it a subscription.'],
    even: ['Close on paper. The paper has been informed of its mistake.', 'A real rivalry, and the Boaters respect it. Up to a point.', 'Dead even, by the narrowest possible definition of even.', 'Neck and neck, and the Boaters have the longer neck.'],
    behind: ['The record shown here is under appeal.', 'A scheduling pattern the Boaters have asked the league to look into.', '{opp} has had the better of the luck. The Boaters have had the better of everything else.', 'The Boaters have been lulling {opp} into a false sense of security since {year}.', 'History will be corrected in due course.'],
  };
  const heroCards = standings.filter(r => !isHero(r.id)).map(r => ({ r, v: vs(HERO, r.id) })).filter(x => x.v).sort((a, b) => b.v.p.games.length - a.v.p.games.length).map(({ r, v }) => {
    const pct = v.w / Math.max(1, v.w + v.l);
    const pool = pct > 0.55 ? SPIN.ahead : pct < 0.45 ? SPIN.behind : SPIN.even;
    const last = v.p.games[0];
    const heroLo = HERO < r.id;
    const [hp, op] = heroLo ? [last[2], last[3]] : [last[3], last[2]];
    const wins = v.p.games.map(g => (heroLo ? g[2] - g[3] : g[3] - g[2])).filter(x => x > 0);
    const text = pool[hash(`${m.slug}-riv-${r.id}`) % pool.length].replace('{opp}', name(r.id)).replace('{year}', v.p.games.at(-1)[0]);
    return `<button type="button" class="tcard rvb" data-k="${v.p.lo}-${v.p.hi}">
      <div class="top">${u.logo(r.id)}<span class="nm">vs ${esc(name(r.id))}</span><span class="rc">${v.w}-${v.l}</span></div>
      <div class="stats" style="grid-template-columns:repeat(3,1fr)"><div>Games<b>${v.p.games.length}</b></div><div>Last meeting<b>${hp > op ? 'W' : hp < op ? 'Review' : 'T'} ${fmt(hp)}–${fmt(op)}</b></div><div>Biggest win<b>${wins.length ? '+' + fmt(Math.max(...wins)) : 'Pending'}</b></div></div>
      <p>${esc(text)}</p>
    </button>`;
  }).join('');

  // ---------- The grid ----------
  const order = [HERO, ...standings.filter(r => !isHero(r.id)).map(r => r.id)];
  // Column headings: the first telling word of the team's name.
  const short = id => esc((name(id).split(/\s+/).find(w => !/^(the|team)$/i.test(w)) ?? name(id)).slice(0, 6));
  const grid = `<div class="tablewrap"><table class="rvg">
    <thead><tr><th></th>${order.map(id => `<th title="${esc(name(id))}">${short(id)}</th>`).join('')}</tr></thead>
    <tbody>${order.map(a => `<tr class="${isHero(a) ? 'me' : ''}"><th><div>${u.logo(a)}<span>${esc(name(a))}</span></div></th>${order.map(b => {
      if (a === b) return '<td class="x"></td>';
      const v = vs(a, b);
      if (!v) return '<td class="x">–</td>';
      return `<td><button type="button" class="rvc ${v.w > v.l ? 'up' : v.w < v.l ? 'dn' : ''}" data-k="${v.p.lo}-${v.p.hi}" aria-label="${esc(name(a))} against ${esc(name(b))}: ${v.w} wins, ${v.l} losses">${v.w}-${v.l}</button></td>`;
    }).join('')}</tr>`).join('')}</tbody>
  </table></div>`;

  // ---------- Superlatives ----------
  const B = id => `<b>${esc(name(id))}</b>`;
  const list = [...pairs.values()];
  const facts = [];
  const most = [...list].sort((a, b) => b.games.length - a.games.length)[0];
  if (most) facts.push(['Most-played rivalry', `${most.games.length} games`, `${B(most.lo)} and ${B(most.hi)}, with the series at ${Math.max(most.loW, most.hiW)}-${Math.min(most.loW, most.hiW)}.`]);
  const tight = list.filter(p => p.games.length >= 8).sort((a, b) => Math.abs(a.loW - a.hiW) - Math.abs(b.loW - b.hiW) || b.games.length - a.games.length)[0];
  if (tight && tight !== most) facts.push(['Closest rivalry', `${Math.max(tight.loW, tight.hiW)}-${Math.min(tight.loW, tight.hiW)}`, `${B(tight.lo)} and ${B(tight.hi)} over ${tight.games.length} games. Nobody has earned the right to talk.`]);
  const lopsided = list.filter(p => p.games.length >= 8).map(p => ({ p, w: p.loW >= p.hiW ? p.lo : p.hi, l: p.loW >= p.hiW ? p.hi : p.lo, pct: Math.max(p.loW, p.hiW) / p.games.length })).filter(x => !isHero(x.l)).sort((a, b) => b.pct - a.pct)[0];
  if (lopsided) facts.push(['Most lopsided', `${Math.max(lopsided.p.loW, lopsided.p.hiW)}-${Math.min(lopsided.p.loW, lopsided.p.hiW)}`, `${B(lopsided.w)} over ${B(lopsided.l)}. At some point it stops being a rivalry and becomes a tradition.`]);
  const playoff = [...list].sort((a, b) => b.playoff - a.playoff)[0];
  if (playoff?.playoff >= 2) facts.push(['Most playoff meetings', `${playoff.playoff} games`, `${B(playoff.lo)} and ${B(playoff.hi)} keep finding each other when it matters.`]);
  const current = all.filter(g => totals.has(g[2]) && totals.has(g[3]) && g[2] !== g[3]);
  const blow = current.map(g => ({ g, w: g[4] >= g[5] ? g[2] : g[3], l: g[4] >= g[5] ? g[3] : g[2], margin: Math.abs(g[4] - g[5]) })).filter(x => !isHero(x.l)).sort((a, b) => b.margin - a.margin)[0];
  if (blow) facts.push(['Biggest blowout ever', `${fmt(blow.margin)} pts`, `${B(blow.w)} over ${B(blow.l)}, ${fmt(Math.max(blow.g[4], blow.g[5]))}–${fmt(Math.min(blow.g[4], blow.g[5]))}, week ${blow.g[1]} of ${blow.g[0]}.`]);
  const close = current.map(g => ({ g, w: g[4] >= g[5] ? g[2] : g[3], l: g[4] >= g[5] ? g[3] : g[2], margin: Math.abs(g[4] - g[5]) })).filter(x => x.margin > 0 && !isHero(x.l)).sort((a, b) => a.margin - b.margin)[0];
  if (close) facts.push(['Closest game ever', `${close.margin < 1 ? close.margin.toFixed(2) : fmt(close.margin)} pts`, `${B(close.w)} over ${B(close.l)}, week ${close.g[1]} of ${close.g[0]}. Still comes up at the draft.`]);
  const high = all.flatMap(g => [[g[2], g[4], g], [g[3], g[5], g]]).filter(x => totals.has(x[0])).sort((a, b) => b[1] - a[1])[0];
  if (high) facts.push(['Highest score ever', fmt(high[1]), `${B(high[0])}, week ${high[2][1]} of ${high[2][0]}.`]);

  // ---------- All-time table ----------
  const table = [...totals.values()].filter(t => t.g).sort((a, b) => (isHero(b.id) - isHero(a.id)) || b.w / (b.w + b.l || 1) - a.w / (a.w + a.l || 1));
  const tableRows = table.map(t => `<tr class="${isHero(t.id) ? 'me' : ''}"><td><span class="team">${u.logo(t.id)}${esc(name(t.id))}</span></td><td class="num">${t.years.size}</td><td>${t.w}-${t.l}${t.t ? '-' + t.t : ''}</td><td class="num">${(100 * t.w / (t.w + t.l || 1)).toFixed(1)}%</td><td class="num">${fmt(t.pf / t.g)}</td><td>${t.pw}-${t.pl}</td><td class="num">${titles.get(t.id) ?? 0}</td></tr>`).join('');

  const json = JSON.stringify({ teams: Object.fromEntries(data.teams.map(t => [t.id, t.name])), hero: HERO, pairs: Object.fromEntries([...pairs].map(([k, p]) => [k, p.games])) }).replace(/</g, '\\u003c');
  const css = `
button.tcard{display:block;width:100%;text-align:left;color:inherit;font:inherit;cursor:pointer}
button.tcard:hover{border-color:var(--flag)}
.rvg{border-collapse:collapse;width:100%;min-width:860px;font-size:13px}
.rvg thead th{font-size:11px;color:var(--muted);padding:8px 4px;background:var(--panel2);text-align:center}
.rvg tbody th{text-align:left;padding:6px 10px;border-top:1px solid var(--line);font:600 13px Inter,sans-serif;text-transform:none;letter-spacing:0}
.rvg tbody th div{display:flex;align-items:center;gap:8px;max-width:210px;white-space:nowrap}
.rvg tbody th span{overflow:hidden;text-overflow:ellipsis}
.rvg tbody th .logo{width:20px;height:20px}
.rvg tr.me th span{color:var(--boat2)}
.rvg td{border-top:1px solid var(--line);border-left:1px solid var(--line);text-align:center;padding:0}
.rvg td.x{background:var(--bg2);color:var(--muted)}
.rvc{width:100%;padding:8px 4px;background:none;border:0;color:var(--soft);font:600 13px Inter,sans-serif;font-variant-numeric:tabular-nums;cursor:pointer}
.rvc.up{color:var(--good);background:#5fd68b12}.rvc.dn{color:var(--bad);background:#ff5a4d0f}
.rvc:hover,.rvc:focus-visible{outline:2px solid var(--flag);outline-offset:-2px}
dialog.rv{width:min(620px,calc(100vw - 20px));max-height:calc(100vh - 28px);padding:0;border:1px solid var(--line);border-top:5px solid var(--flag);border-radius:10px;background:var(--panel);color:var(--text);overflow:auto}
dialog.rv::backdrop{background:#000b}
.rv-in{padding:18px 18px 20px;position:relative}
.rv-x{position:absolute;top:8px;right:10px;background:none;border:0;color:var(--muted);font-size:30px;line-height:1;cursor:pointer;padding:4px 8px}
.rv h3{font-size:26px;margin:0 34px 4px 0;display:block}
.rv-rec{font:400 40px Anton,sans-serif;color:var(--flag);margin:6px 0 2px}
.rv-sub{color:var(--muted);font-size:13px;margin-bottom:12px}
.rv table{width:100%;border-collapse:collapse;font-size:14px}
.rv td{padding:6px 8px 6px 0;border-top:1px solid var(--line);font-variant-numeric:tabular-nums}
.rv td.when{color:var(--muted);white-space:nowrap}
.rv td.kind{color:var(--muted);font-size:12px}
.rv td b{color:#fff}
`;
  return subShell('rivalries', {
    title: 'Rivalries', h1: 'Rivalries', flag: `All-time · ${first} to ${data.season}`,
    lede: `${cap(numberWord(seasons.length + 1))} seasons of head-to-head records. Every grudge in the league, with receipts.`,
    description: `${ctx.league} rivalries: all-time head-to-head records between every pair of teams since ${first}.`,
    sections: [['boaters', 'Boaters vs the world'], ['grid', 'The grid'], ['records', 'Records'], ['alltime', 'All-time table']],
    extraCss: css,
    extraBody: `<dialog id="rv" class="rv" aria-labelledby="rv-title"></dialog>
<script type="application/json" id="rvdata">${json}</script>
<script>${clientJs}</script>`,
    body: `
<section id="boaters">
  <h2>Boaters vs <em>the world</em></h2>
  <p class="sub">The Showboaters against every other team, most-played first. Tap a card for every game.</p>
  <div class="cards">${heroCards}</div>
</section>
<section id="grid">
  <h2>The <em>grid</em></h2>
  <p class="sub">Each row is that team's all-time record against the team in each column. Tap a record for every game between the two.</p>
  ${grid}
</section>
<section id="records">
  <h2>For the <em>record</em></h2>
  <p class="sub">The extremes, among teams still in the league.</p>
  <div class="facts">${facts.map(([k, v, d]) => `<div class="fact"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="d">${d}</div></div>`).join('')}</div>
</section>
<section id="alltime">
  <h2>All-time <em>table</em></h2>
  <p class="sub">Every game since ${first}, playoffs and consolation games included. Sorted by winning percentage, after the customary first row.</p>
  <div class="tablewrap"><table class="standings" style="min-width:720px">
    <thead><tr><th>Team</th><th class="num">Seasons</th><th>Record</th><th class="num">Win %</th><th class="num">Points a game</th><th>Playoffs</th><th class="num">Titles</th></tr></thead>
    <tbody>${tableRows}</tbody>
  </table></div>
  <p class="fine">From ESPN's records for ${first} through ${data.season}. Teams are followed by owner and listed under today's names; games against owners who have left count in the all-time table but not in the grid. In seasons played under the league's own playoff format, "playoffs" means the six-team bracket in weeks 15 to 17.</p>
</section>`,
  });
}
