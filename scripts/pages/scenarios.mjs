// Scenario machine: pick the winner of every regular-season game and see the seeds and
// first-round pairings that would follow. All of the work happens in the browser
// (lib/scenario.client.js); this page supplies the schedule, the real results and the
// league's seeding rules (ctx.scenario).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc } from '../lib/core.mjs';

const clientJs = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'lib', 'scenario.client.js'), 'utf8');

export function scenarioPage({ m, ctx, subShell }) {
  const { data, isHero, pts, regWeeks, gamesPlayed, rec } = m;
  const sc = ctx.scenario;
  const games = data.schedule.filter(s => s.week <= regWeeks).sort((a, b) => a.week - b.week).map(s => {
    const hp = pts(s.week, s.home), ap = pts(s.week, s.away);
    const winner = s.week <= gamesPlayed ? (hp > ap ? s.home : ap > hp ? s.away : 0) : 0;
    return [s.week, s.home, s.away, winner];
  });
  const left = games.filter(g => !g[3]).length;
  const json = JSON.stringify({
    teams: data.teams.map(t => ({ id: t.id, name: t.name, hero: isHero(t.id), pf: Math.round(rec.get(t.id).pf * 10) / 10 })),
    games, tags: sc.tags, pairs: sc.pairs, cuts: sc.cuts, nick: m.nick ?? 'Boaters',
  }).replace(/</g, '\\u003c');
  const css = `
.sc{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:22px;align-items:start}
.sc-side{position:sticky;top:56px}
.sc-bar{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 14px}
.sc-bar button{background:var(--panel2);border:1px solid var(--line);color:var(--text);font:700 14px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;padding:7px 14px;border-radius:5px;cursor:pointer}
.sc-bar button:hover{border-color:var(--flag);color:var(--flag)}
#sc-note{color:var(--soft);font-size:14px;margin:10px 0 14px;min-height:42px}
.sc-week{margin-bottom:16px}
.sc-game{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px}
.sc-game button{background:var(--panel);border:1px solid var(--line);color:var(--muted);font:600 14px Inter,sans-serif;padding:9px 10px;border-radius:6px;cursor:pointer;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sc-game button:hover{border-color:var(--wire)}
.sc-game button.on{background:#3fbf6326;border-color:var(--turf2);color:#fff}
.sc-game button.on::after{content:" ✓";color:var(--turf2)}
.sc-game button.flip{background:#ffd21f24;border-color:var(--flag)}
.sc-game button.flip::after{content:" ✎";color:var(--flag)}
.sc-game button.hero.on{color:var(--boat2)}
.sc .standings{min-width:0}
.sc .standings td,.sc .standings th{padding:7px 10px}
#sc-pairs{list-style:none;margin:14px 0 0;padding:0;border:1px solid var(--line);border-radius:8px;background:var(--panel)}
#sc-pairs li{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;padding:8px 12px;border-top:1px solid var(--line);font-size:14px}
#sc-pairs li:first-child{border-top:0}
#sc-pairs .k{font:700 12px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);width:100%}
#sc-pairs i{color:var(--muted);font-style:normal}
#sc-pairs .me{color:var(--boat2);font-weight:700}
@media(max-width:860px){.sc{grid-template-columns:1fr}.sc-side{position:static}}
`;
  return subShell('scenarios', {
    title: 'Scenario machine', h1: 'Scenario machine', flag: left ? `${left} games still to play` : 'What-if mode',
    lede: left ? 'Pick the winners of the games still to come and watch the seeds move.' : 'The regular season is over, so this is a what-if machine now. Flip any result and see where everyone would have landed.',
    description: `${ctx.league} scenario machine: pick the winners and see the playoff seeds and pairings that follow.`,
    sections: [['machine', 'The machine']],
    extraCss: css,
    extraBody: `<script type="application/json" id="scdata">${json}</script>
<script>${clientJs}</script>`,
    body: `
<section id="machine">
  <h2>Pick the <em>winners</em></h2>
  <p class="sub">Tap a team to give it the win. A green tick is the pick; a yellow pencil is a result you have changed from real life.</p>
  <div class="sc-bar"><button type="button" id="sc-reset">Real results</button><button type="button" id="sc-chalk">All favorites</button><button type="button" id="sc-clear">Blank slate</button></div>
  <div class="sc">
    <div class="sc-side">
      <div class="tablewrap"><table class="standings">
        <thead><tr><th>Seed</th><th>Team</th><th>Record</th><th class="num">Points</th><th>Result</th></tr></thead>
        <tbody id="sc-table"></tbody>
      </table></div>
      <p id="sc-note" aria-live="polite"></p>
      <h4>${esc(sc.pairsTitle)}</h4>
      <ol id="sc-pairs"></ol>
      <p class="fine">${esc(sc.note)} Seeds go by wins, then total points scored. Points stay as they really are whatever you pick, so close calls on the tiebreaker are only a guide. "All favorites" gives every game to the team with more points on the season.</p>
    </div>
    <div id="sc-games"></div>
  </div>
</section>`,
  });
}
