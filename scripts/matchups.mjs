// Full matchup pages: every player in each game with projection, score, stat line, injury
// status and NFL game status. Clicking a player opens a profile with season numbers, a game
// log and the latest news headlines.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ui, shell, esc, fmt } from './lib/core.mjs';
import { SUBS } from './extras.mjs';
import { ODDS_CSS } from './lib/odds.mjs';

const clientJs = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'lib', 'profile.client.js'), 'utf8');

const POS = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' };
const SLOT = { 0: 'QB', 2: 'RB', 4: 'WR', 6: 'TE', 16: 'D/ST', 17: 'K', 23: 'FLEX', 20: 'BE', 21: 'IR' };
const SLOT_ORDER = [0, 2, 4, 6, 23, 16, 17];
const INJ = {
  QUESTIONABLE: ['Q', 'Questionable'], DOUBTFUL: ['D', 'Doubtful'], OUT: ['O', 'Out'],
  INJURY_RESERVE: ['IR', 'Injured reserve'], SUSPENSION: ['SUSP', 'Suspended'], DAY_TO_DAY: ['DTD', 'Day to day'],
};
const kick = new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });

// m: the league model. sections: [{ id, title, sub, games }], where each game is
// { id, week, aTeam, bTeam, aPts, bPts, status, winner, label, aSeed, bSeed }.
export function buildMatchups(m, { league, leaguePath, ogImage, sections, players, nfl, otherLeague }) {
  const base = '../../';
  const u = ui(m, base);
  const { name, isHero, lineupOf } = m;
  const cards = players?.players ?? {};

  // Where an NFL team stands in a given week: opponent, kickoff or score.
  function gameInfo(week, pro) {
    const g = nfl.games?.[week]?.[pro];
    if (!g) return { text: pro ? 'Bye week' : 'Free agent', state: 'none' };
    const where = `${g.home ? 'vs' : '@'} ${nfl.teams[g.opp]?.abbrev ?? ''}`;
    const st = nfl.status?.[g.event];
    if (!st) return { text: where, state: week < m.cur ? 'post' : 'pre' };
    if (st.state === 'pre') return { text: `${where} · ${kick.format(new Date(g.date))} ET`, state: 'pre' };
    const mine = st.scores?.[pro] ?? 0, theirs = st.scores?.[g.opp] ?? 0;
    if (st.state === 'in') return { text: `${where} · ${mine}-${theirs} · ${st.detail}`, state: 'in' };
    return { text: `${mine > theirs ? 'W' : mine < theirs ? 'L' : 'T'} ${mine}-${theirs} ${where}`, state: 'post' };
  }

  // Player cards for the profile popup, gathered as rows are drawn. The first time a player
  // appears wins, and the current week is drawn first.
  const embed = {};
  function remember(p, week, teamId, info, final) {
    if (embed[p.id]) return;
    const c = cards[p.id] ?? {};
    const team = nfl.teams?.[p.pro] ?? {};
    const lastWeek = Math.min(m.cur, 17);
    const log = [];
    for (let w = 1; w <= lastWeek; w++) {
      const v = c.log?.[w];
      // A week with no entry is a bye, an absence, or a game that hasn't been played yet.
      log.push([w, v ?? null, v == null && team.bye === w ? 1 : 0]);
    }
    const played = info.state === 'in' || info.state === 'post' || final;
    const inj = INJ[p.inj ?? c.inj] ?? null;
    embed[p.id] = {
      n: p.name, pos: POS[p.pos] ?? '', tn: team.name ?? '', j: c.jersey ?? '',
      inj, pts: c.pts ?? 0, gp: Object.keys(c.log ?? {}).length, rank: c.rank ?? null, own: c.owned ?? null, st: c.started ?? null,
      log, news: c.news ?? [],
      wk: { w: week, slot: SLOT[p.slot] ?? '', g: info.text, proj: p.proj, pts: played ? p.pts : null, line: p.line ?? '' },
      by: name(teamId),
      img: p.id < 0 ? `https://a.espncdn.com/i/teamlogos/nfl/500/${(team.abbrev ?? '').toLowerCase()}.png` : `https://a.espncdn.com/i/headshots/nfl/players/full/${p.id}.png`,
      url: p.id < 0 ? `https://www.espn.com/nfl/team/_/name/${(team.abbrev ?? '').toLowerCase()}` : `https://www.espn.com/nfl/player/_/id/${p.id}`,
    };
  }

  function playerRow(p, week, teamId, final) {
    const info = gameInfo(week, p.pro);
    remember(p, week, teamId, info, final);
    const played = info.state === 'in' || info.state === 'post' || final;
    const inj = !final && INJ[p.inj] ? `<span class="inj inj-${INJ[p.inj][0].toLowerCase()}" title="${INJ[p.inj][1]}">${INJ[p.inj][0]}</span>` : '';
    const abbrev = nfl.teams?.[p.pro]?.abbrev ?? '';
    return `<tr class="${info.state === 'in' ? 'live' : ''}">
      <td class="slot">${SLOT[p.slot] ?? ''}</td>
      <td class="who"><button type="button" class="pbtn" data-p="${p.id}">${esc(p.name)}</button>${inj}
        <div class="meta">${esc([POS[p.pos], abbrev].filter(Boolean).join(' · '))} · ${info.state === 'in' ? '<i class="dot"></i>' : ''}${esc(info.text)}</div>
        ${p.line ? `<div class="line">${esc(p.line)}</div>` : ''}</td>
      <td class="num pj">${fmt(p.proj)}</td>
      <td class="num pts">${played ? fmt(p.pts) : '–'}</td>
    </tr>`;
  }

  function teamBox(g, teamId, seed, score) {
    const final = g.status === 'final';
    const lineup = lineupOf(g.week, teamId);
    const starters = lineup.filter(p => p.slot !== 20 && p.slot !== 21).sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
    const bench = lineup.filter(p => p.slot === 20).sort((a, b) => b.proj - a.proj);
    const ir = lineup.filter(p => p.slot === 21);
    const sum = (list, k) => list.reduce((s, p) => s + p[k], 0);
    const toPlay = starters.filter(p => gameInfo(g.week, p.pro).state === 'pre').length;
    const cls = final ? (g.winner === teamId ? 'won' : 'lost') : '';
    return `<div class="mx-team ${isHero(teamId) ? 'me' : ''}">
      <div class="mx-th ${cls}">${u.logo(teamId)}<span class="seed">${seed ?? ''}</span><span class="tname">${esc(name(teamId))}</span>
        <span class="mx-tot"><b>${g.status === 'upcoming' ? '–' : fmt(score)}</b><span>proj ${fmt(sum(starters, 'proj'))}</span></span></div>
      ${lineup.length ? `<table class="bx">
        <thead><tr><th>Slot</th><th>Player</th><th class="num">Proj</th><th class="num">Pts</th></tr></thead>
        <tbody>${starters.map(p => playerRow(p, g.week, teamId, final)).join('')}
          <tr class="sum"><td></td><td>Starters${!final && toPlay ? ` · ${toPlay} yet to play` : ''}</td><td class="num">${fmt(sum(starters, 'proj'))}</td><td class="num">${g.status === 'upcoming' ? '–' : fmt(score)}</td></tr></tbody>
        <tbody class="bn"><tr class="sep"><td colspan="4">Bench</td></tr>${bench.map(p => playerRow(p, g.week, teamId, final)).join('')}
          ${ir.length ? `<tr class="sep"><td colspan="4">Injured reserve</td></tr>${ir.map(p => playerRow(p, g.week, teamId, final)).join('')}` : ''}</tbody>
      </table>` : `<p class="mx-none">ESPN hasn't opened this week's lineups yet. They appear here once it does, usually on Tuesday.</p>`}
    </div>`;
  }

  const gameBlock = g => `<article class="mx ${isHero(g.aTeam) || isHero(g.bTeam) ? 'hero-game' : ''}" id="g-${esc(g.id)}">
    <div class="story-head"><span class="tag">${esc(g.label)}</span><span class="tags">${u.statusChip(g.status)}</span></div>
    ${g.probHtml ?? ''}
    <div class="mx-cols">${teamBox(g, g.aTeam, g.aSeed, g.aPts)}${teamBox(g, g.bTeam, g.bSeed, g.bPts)}</div>
  </article>`;

  const live = sections.filter(s => s.games.length);
  const body = live.length ? live.map(s => `<section id="${s.id}">
  <h2>${s.title}</h2>
  <p class="sub">${esc(s.sub)}</p>
  ${s.games.map(gameBlock).join('')}
</section>`).join('') + `
<p class="fine" style="margin-top:26px">Projections, scores, injury tags and ownership numbers are ESPN's. Tap any player for a profile. News headlines are Rotowire's, as carried by ESPN; follow the link in a profile for the full story.</p>`
    : `<section><h2>No <em>matchups</em></h2><p class="sub">The season is over. See you at the draft.</p></section>`;

  const css = `
.mx{background:var(--panel);border:1px solid var(--line);border-top:4px solid var(--turf2);border-radius:8px;margin:0 0 22px;overflow:hidden;scroll-margin-top:54px}
.mx-cols{display:grid;grid-template-columns:1fr 1fr}
.mx .wp{border-top:0;border-bottom:1px solid var(--line)}
.mx-team{min-width:0}
.mx-team+.mx-team{border-left:1px solid var(--line)}
.mx-team.me{background:#2f6fe012}
.mx-th{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--line)}
.mx-th .seed{color:var(--muted);font-size:12px;font-weight:700}
.mx-th .tname{flex:1;min-width:0;font-weight:700;font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mx-team.me .tname{color:var(--boat2)}
.mx-tot{text-align:right;line-height:1.1}
.mx-tot b{display:block;font:400 28px Anton,sans-serif;letter-spacing:.02em}
.mx-tot span{font-size:11px;color:var(--muted)}
.mx-th.won .mx-tot b{color:var(--flag)}.mx-th.lost{opacity:.65}
.mx-none{padding:16px 14px;color:var(--muted);margin:0}
table.bx{width:100%;border-collapse:collapse;table-layout:fixed}
.bx th{font-size:11px;color:var(--muted);text-align:left;padding:6px 8px;background:var(--panel2)}
.bx td{padding:7px 8px;border-top:1px solid var(--line);vertical-align:top}
.bx th:first-child,.bx td.slot{width:46px;padding-left:14px}
.bx th.num,.bx td.num{width:52px;text-align:right;font-variant-numeric:tabular-nums}
.bx td.slot{font:700 12px "Barlow Condensed",sans-serif;letter-spacing:.06em;color:var(--muted);padding-top:10px}
.bx td.pj{color:var(--muted)}
.bx td.pts{font-weight:700}
.bx .who{overflow:hidden}
.pbtn{background:none;border:0;padding:0;margin:0;color:var(--text);font:600 15px Inter,sans-serif;cursor:pointer;text-align:left;text-decoration:underline dotted var(--wire);text-underline-offset:3px}
.pbtn:hover,.pbtn:focus-visible{color:var(--flag);outline:none}
.meta{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.line{font-size:12px;color:var(--soft)}
.dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--live);margin-right:5px}
tr.live .pts{color:var(--flag)}
.bx .sum td{background:var(--panel2);font-weight:700;font-size:13px}
.bx .sep td{background:var(--bg2);font:700 11px "Barlow Condensed",sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);padding:5px 14px}
.bx .bn .pbtn{font-weight:500;color:var(--soft)}
.inj{display:inline-block;margin-left:6px;padding:0 5px;border-radius:3px;font:700 10px/16px Inter,sans-serif;letter-spacing:.04em;vertical-align:1px;background:#ff5a4d26;color:var(--red)}
.inj-q,.inj-dtd{background:#ffd21f26;color:var(--flag)}
.inj-ok{background:#5fd68b26;color:var(--good)}
dialog.pd{width:min(600px,calc(100vw - 20px));max-height:calc(100vh - 28px);padding:0;border:1px solid var(--line);border-top:5px solid var(--flag);border-radius:10px;background:var(--panel);color:var(--text);overflow:auto}
dialog.pd::backdrop{background:#000b}
.pd-in{padding:18px 18px 20px;position:relative}
.pd-x{position:absolute;top:8px;right:10px;background:none;border:0;color:var(--muted);font-size:30px;line-height:1;cursor:pointer;padding:4px 8px}
.pd-x:hover{color:var(--text)}
.pd-top{display:flex;gap:14px;align-items:center;padding-right:34px}
.pd-img{width:104px;height:76px;object-fit:cover;object-position:top;border-radius:8px;background:var(--panel2);flex:none}
.pd h3{font-size:30px;margin:0}
.pd-meta{color:var(--muted);font-size:14px;margin:3px 0 6px}
.pd-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.pd-chips .inj{margin-left:0;font-size:11px;padding:1px 7px}
.pd-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(92px,1fr));gap:8px;margin-top:16px}
.pd-tile{background:var(--bg2);border:1px solid var(--line);border-radius:6px;padding:8px 10px}
.pd-tile b{display:block;font:400 22px Anton,sans-serif;color:var(--flag)}
.pd-tile span{font-size:11px;color:var(--muted)}
.pd h4{margin:18px 0 8px;font-size:13px}
.pd-wk{background:var(--bg2);border:1px solid var(--line);border-radius:6px;padding:10px 12px;font-size:14px}
.pd-wk>div:first-child span{font:700 12px "Barlow Condensed",sans-serif;letter-spacing:.06em;color:var(--muted);margin-right:8px}
.pd-nums{display:flex;gap:18px;margin-top:6px;color:var(--muted)}
.pd-nums b{color:var(--text);font-size:16px}
.pd-line{margin-top:6px;color:var(--soft);font-size:13px}
.pd-log{display:flex;gap:3px;align-items:flex-end;height:118px}
.lg{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px}
.lg b{font:500 10px Inter,sans-serif;color:var(--soft)}
.lg i{display:block;width:100%;background:var(--turf2);border-radius:2px 2px 0 0}
.lg span{font-size:10px;color:var(--muted)}
.lg.off b{color:var(--muted)}
.pd-news{list-style:none;margin:0;padding:0}
.pd-news li{display:flex;gap:12px;padding:8px 0;border-top:1px solid var(--line);font-size:14px}
.pd-news li:first-child{border-top:0;padding-top:0}
.pd-news time{flex:none;width:48px;color:var(--muted);font-size:12px;padding-top:2px}
.pd-news p{margin:0;color:var(--soft)}
.pd-src{color:var(--muted);font-size:12px;margin:6px 0 0}
.pd .more{display:inline-block;margin-top:14px}
@media(max-width:820px){.mx-cols{grid-template-columns:1fr}.mx-team+.mx-team{border-left:0;border-top:4px solid var(--line)}}
@media(max-width:420px){.lg b{font-size:8px}.pd h3{font-size:24px}.pd-img{width:84px;height:62px}}
`;
  const wpCss = `
.wp{padding:9px 14px 10px;background:var(--bg2)}
.wp-cap{display:flex;justify-content:space-between;gap:10px;font:700 11px "Barlow Condensed",sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin-bottom:5px}
.wp-row{display:flex;align-items:center;gap:8px;font:400 17px Anton,sans-serif;font-variant-numeric:tabular-nums}
.wp-bar{flex:1;display:flex;height:10px;border-radius:3px;overflow:hidden;background:var(--line)}
.wp-bar i{display:block;background:var(--flag)}
.wp-bar i+i{background:var(--wire);flex:1}
.wp-bar i.me{background:var(--boat)}
.wp-foot{font-size:12px;color:var(--muted);margin-top:5px}
`;
  const json = JSON.stringify(embed).replace(/</g, '\\u003c');
  const first = live[0];
  return shell({
    base, path: `${leaguePath}matchups/`, title: `${league} matchups · Showboaters`,
    description: `Full ${league} matchups: projections, live scores, injury status and player profiles.`,
    ogImage,
    kicker: league, h1: 'Full matchups', flag: first ? first.flag : 'Season complete',
    lede: 'Every player in every game: projection, score, stat line and injury status. Tap a name for the full profile.',
    updated: m.updated,
    nav: [
      { href: '../', label: `← ${league}`, home: true },
      ...live.map(s => ({ href: `#${s.id}`, label: s.nav })),
      ...SUBS.filter(([p]) => p !== 'matchups').map(([p, label]) => ({ href: `../${p}/`, label, home: true })),
      { href: base, label: 'Showboaters home', home: true },
      ...(otherLeague ? [{ href: `${base}${otherLeague.path}matchups/`, label: `${otherLeague.name} matchups →`, home: true }] : []),
    ],
    body,
    extraCss: css + wpCss + ODDS_CSS + '.mx .bk{border-top:0;border-bottom:1px solid var(--line)}',
    extraBody: `<dialog id="pd" class="pd" aria-labelledby="pd-name"></dialog>
<script type="application/json" id="pdata">${json}</script>
<script>${clientJs}</script>`,
  });
}
