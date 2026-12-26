// Manager report cards: every lineup compared with the best one that team could have set
// from its starters and bench that week.
// House rule: the Boaters get an A+. Their real numbers are shown and described kindly.
import { esc, fmt } from '../lib/core.mjs';
import { grade } from '../lib/analysis.mjs';

// Season grades are on a curve, best lineup-setter first.
const CURVE = ['A', 'A-', 'B+', 'B+', 'B', 'B', 'B-', 'C+', 'C', 'C-', 'D', 'F'];
const grCls = g => `gr gr-${g[0].toLowerCase()}`;

export function reportPage({ m, ctx, u, cards, subShell }) {
  const { name, isHero, heroId: HERO } = m;
  const B = id => `<b>${esc(name(id))}</b>`;
  const season = [...cards.season.values()].sort((a, b) => b.eff - a.eff);
  const others = season.filter(s => !isHero(s.id));
  const curve = id => {
    const i = others.findIndex(s => s.id === id);
    return i === others.length - 1 ? 'F' : CURVE[Math.min(i, CURVE.length - 2)];
  };
  const hero = cards.season.get(HERO);
  const order = [...(hero ? [hero] : []), ...others];
  const seasonRows = order.map(s => {
    const me = isHero(s.id), g = me ? 'A+' : curve(s.id);
    return `<tr class="${me ? 'me' : ''}"><td><span class="${me ? 'gr gr-me' : grCls(g)}">${g}</span></td><td><span class="team">${u.logo(s.id)}${esc(name(s.id))}</span></td>
      <td class="num">${(s.eff * 100).toFixed(1)}%</td><td class="num">${fmt(s.left)}</td><td class="num">${s.perfect}</td><td class="num">${me ? '0*' : s.costly}</td></tr>`;
  }).join('');

  // The latest finished week, card by card.
  const week = Math.max(0, ...Object.keys(cards.weeks).map(Number));
  const latest = [...(cards.weeks[week] ?? [])].sort((a, b) => (isHero(b.id) - isHero(a.id)) || b.eff - a.eff);
  const weekCards = latest.map(c => {
    const me = isHero(c.id), g = me ? 'A+' : grade(c.eff);
    const verdict = me
      ? (c.left < 0.05 ? 'A perfect lineup. Naturally.' : `Scored ${fmt(c.actual)} and kept ${fmt(c.left)} in reserve. Other teams call that leaving points on the bench. The Boaters call it depth.`)
      : c.left < 0.05 ? 'A perfect lineup. Every right answer, in the right slot.'
      : c.swap ? `Started ${esc(c.swap.out)} (${fmt(c.swap.outPts)}) with ${esc(c.swap.in)} (${fmt(c.swap.inPts)}) on the bench.${c.cost ? ` Lost by ${fmt(c.margin)}. That one was on the coach.` : c.lost ? '' : ' Won anyway.'}`
      : `Left ${fmt(c.left)} on the bench.`;
    return `<div class="tcard ${me ? 'me' : ''}">
      <div class="top"><span class="${me ? 'gr gr-me' : grCls(g)}">${g}</span>${u.logo(c.id)}<span class="nm">${esc(name(c.id))}</span><span class="rc">${(c.eff * 100).toFixed(0)}%</span></div>
      <div class="stats" style="grid-template-columns:repeat(3,1fr)"><div>Scored<b>${fmt(c.actual)}</b></div><div>Best possible<b>${fmt(c.best)}</b></div><div>${me ? 'In reserve' : 'Left on bench'}<b>${fmt(c.left)}</b></div></div>
      <p>${verdict}</p>
    </div>`;
  }).join('');

  // The season's most expensive decisions.
  const all = Object.values(cards.weeks).flat().filter(c => !isHero(c.id) && c.swap);
  const blunders = [...all].sort((a, b) => b.swap.gain - a.swap.gain).slice(0, 8);
  const blunderRows = blunders.map(c => `<tr><td>${c.week}</td><td><span class="team">${u.logo(c.id)}${esc(name(c.id))}</span></td><td>${esc(c.swap.out)} <span class="st meh">${fmt(c.swap.outPts)}</span></td><td>${esc(c.swap.in)} <span class="st good">${fmt(c.swap.inPts)}</span></td><td class="num">${fmt(c.swap.gain)}</td><td>${c.cost ? '<span class="st out">Cost the game</span>' : c.lost ? '<span class="st meh">Lost anyway</span>' : '<span class="st good">Won anyway</span>'}</td></tr>`).join('');
  const costly = Object.values(cards.weeks).flat().filter(c => !isHero(c.id) && c.cost).sort((a, b) => b.week - a.week).slice(0, 10);

  return subShell('report-cards', {
    title: 'Report cards', h1: 'Manager report cards', flag: cards.lastDone < 1 ? 'Grading starts after week 1' : `Through week ${cards.lastDone}`,
    lede: 'Every lineup, graded against the best one that team could have set from its own roster.',
    description: `${ctx.league} manager report cards: lineup grades, points left on the bench and the decisions that cost games.`,
    sections: [['season', 'Season grades'], ...(week ? [['week', `Week ${week}`]] : []), ...(blunders.length ? [['decisions', 'Worst decisions']] : [])],
    body: `
<section id="season">
  <h2>Season <em>grades</em></h2>
  <p class="sub">Graded on a curve, because somebody has to finish last. One team is graded separately, because somebody has to finish first.</p>
  ${order.length ? `<div class="tablewrap"><table class="standings" style="min-width:640px">
    <thead><tr><th>Grade</th><th>Team</th><th class="num">Of best possible</th><th class="num">Left on bench</th><th class="num">Perfect weeks</th><th class="num">Self-inflicted losses</th></tr></thead>
    <tbody>${seasonRows}</tbody>
  </table></div>` : '<p class="note-box">No lineups to grade yet. The first report cards come out when week 1 is final. The Boaters\' A+ is already on file.</p>'}
  <p class="fine">Of best possible: points scored as a share of the highest-scoring legal lineup from that week's starters and bench. Self-inflicted losses: games lost by fewer points than were left on the bench. *The Boaters have never lost a game through any fault of their own.</p>
</section>
${week ? `<section id="week">
  <h2>Week ${week} <em>report cards</em></h2>
  <p class="sub">The most recent finished week, best grade first after the obvious one.</p>
  <div class="cards">${weekCards}</div>
</section>` : ''}
${blunders.length ? `<section id="decisions">
  <h2>The worst <em>decisions</em></h2>
  <p class="sub">The biggest single sit-or-start mistakes of the season. Hindsight is undefeated.</p>
  <div class="tablewrap"><table class="standings" style="min-width:720px">
    <thead><tr><th>Week</th><th>Team</th><th>Started</th><th>Benched</th><th class="num">Points lost</th><th>Result</th></tr></thead>
    <tbody>${blunderRows}</tbody>
  </table></div>
  ${costly.length ? `<h3><span class="dot" style="--c:var(--red)"></span>Games the coach lost</h3>
  <p class="sub">Lost by less than the points sitting on their own bench.</p>
  <ul class="moves">${costly.map(c => `<li><time>Wk ${c.week}</time><span>${B(c.id)} lost to ${esc(name(c.opp))} by ${fmt(c.margin)} with ${fmt(c.left)} on the bench.</span></li>`).join('')}</ul>` : ''}
</section>` : ''}`,
  });
}
