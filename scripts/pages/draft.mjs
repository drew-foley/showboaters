// Draft and keeper report: who got the most out of draft night, the steals and busts, the
// full draft board, and who each team should think about keeping next year.
// House rule: the Boaters' draft is an A+ and their picks are never listed as busts.
import { esc, fmt, ordinal } from '../lib/core.mjs';

const POS = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' };
const CURVE = ['A', 'A-', 'B+', 'B+', 'B', 'B', 'B-', 'C+', 'C', 'C-', 'D', 'F'];
const grCls = g => `gr gr-${g[0].toLowerCase()}`;

export function draftPage({ m, ctx, u, draft, subShell }) {
  const { data, name, isHero, heroId: HERO } = m;
  if (!draft) {
    return subShell('draft', { title: 'Draft and keepers', h1: 'Draft and keepers', flag: `${data.season} draft`, lede: '', description: `${ctx.league} draft report.`, body: '<section><h2>No <em>draft</em> yet</h2><p class="sub">The draft report appears once the league has drafted.</p></section>' });
  }
  // Grades need some season to go on; before that, only the board and keeper costs are shown.
  const graded = Math.min(m.openWeek - 1, m.lastWeek) >= 4;
  const posRank = p => (p.rank && POS[p.pos] ? `${POS[p.pos]}${p.rank}` : POS[p.pos] ?? '');
  const others = draft.teams.filter(t => !isHero(t.id));
  const curve = id => { const i = others.findIndex(t => t.id === id); return i === others.length - 1 ? 'F' : CURVE[Math.min(i, CURVE.length - 2)]; };
  const hero = draft.teams.find(t => isHero(t.id));
  const gradeRows = [...(hero ? [hero] : []), ...others].map(t => {
    const me = isHero(t.id), g = me ? 'A+' : curve(t.id);
    const miss = me ? 'None. Every pick was a decision, and every decision was correct.' : t.worst ? `${esc(t.worst.name)} <span class="st meh">round ${t.worst.round}, ${fmt(t.worst.pts)} pts</span>` : '';
    return `<tr class="${me ? 'me' : ''}"><td><span class="${me ? 'gr gr-me' : grCls(g)}">${g}</span></td><td><span class="team">${u.logo(t.id)}${esc(name(t.id))}</span></td>
      <td>${t.best ? `${esc(t.best.name)} <span class="st good">round ${t.best.round}, ${fmt(t.best.pts)} pts</span>` : ''}</td><td>${miss}</td></tr>`;
  }).join('');

  const pickRow = p => `<tr class="${isHero(p.teamId) ? 'me' : ''}"><td>${p.round}.${String(p.pick - (p.round - 1) * draft.teamsN).padStart(2, '0')}</td><td>${esc(p.name)}${p.keeper ? ' <span class="chip">Keeper</span>' : ''}</td><td>${posRank(p)}</td><td><span class="team">${u.logo(p.teamId)}${esc(name(p.teamId))}</span></td><td class="num">${fmt(p.pts)}</td></tr>`;
  const steals = [...draft.picks].sort((a, b) => b.surplus - a.surplus).slice(0, 10);
  const busts = draft.picks.filter(p => p.round <= 6 && !isHero(p.teamId)).sort((a, b) => a.surplus - b.surplus || a.pick - b.pick).slice(0, 10);
  const pickTable = list => `<div class="tablewrap"><table class="standings" style="min-width:600px"><thead><tr><th>Pick</th><th>Player</th><th>Finish</th><th>Drafted by</th><th class="num">Points</th></tr></thead><tbody>${list.map(pickRow).join('')}</tbody></table></div>`;

  const board = Array.from({ length: draft.rounds }, (_, r) => {
    const list = draft.picks.filter(p => p.round === r + 1);
    return `<details class="rd"><summary>Round ${r + 1}</summary>${pickTable(list)}</details>`;
  }).join('');

  // ---------- Keepers ----------
  const how = p => (p.kept ? `Kept this year in round ${p.round}` : p.round ? `Drafted in round ${p.round}` : 'Undrafted');
  const costText = p => (p.eligible ? `${ordinal(p.bumped ?? p.cost)} round` : 'Not keepable');
  const keeperCards = [...draft.keeperTeams].sort((a, b) => (isHero(b.id) - isHero(a.id)) || m.seedOf(a.id) - m.seedOf(b.id)).map(t => {
    const me = isHero(t.id);
    // Defenses are never worth a keeper spot.
    const sensible = t.players.filter(p => p.eligible && p.pos !== 16 && p.pos !== 5 && p.keepSurplus > 0).slice(0, data.keepers || 2).map(p => ({ ...p }));
    if (sensible.length === 2 && sensible[0].cost === sensible[1].cost) sensible[1].bumped = Math.max(1, sensible[1].cost - 1);
    const rest = t.players.filter(p => p.eligible && p.pos !== 16 && p.pos !== 5 && !sensible.find(s => s.id === p.id)).slice(0, 4);
    const locked = t.players.filter(p => !p.eligible).sort((a, b) => b.pts - a.pts);
    const line = p => `<tr><td>${esc(p.name)} <span class="st meh">${posRank(p)}</span></td><td>${how(p)}</td><td class="num">${fmt(p.pts)}</td><td>${costText(p)}${p.bumped ? '*' : ''}</td></tr>`;
    return `<div class="tcard ${me ? 'me' : ''}" style="padding-bottom:8px">
      <div class="top">${u.logo(t.id)}<span class="nm">${esc(name(t.id))}</span></div>
      <p style="margin:10px 0 8px">${sensible.length
        ? `${me ? 'Every Boater is worth keeping. The rules allow two: ' : 'Best value: '}${sensible.map(p => `<b style="color:var(--text)">${esc(p.name)}</b> for a ${ordinal(p.bumped ?? p.cost)}`).join(' and ')}.`
        : me ? 'Every Boater is worth keeping. The rules will have to be consulted.' : 'Nobody on this roster is a bargain at next year\'s price. Back to the draft board.'}</p>
      <table class="kp"><thead><tr><th>Player</th><th>This year</th><th class="num">Pts</th><th>Cost to keep</th></tr></thead>
        <tbody>${[...sensible, ...rest].map(line).join('')}${locked.length ? `<tr class="sep"><td colspan="4">Would cost a pick before round 1</td></tr>${locked.map(line).join('')}` : ''}</tbody></table>
    </div>`;
  }).join('');

  const css = `
.rd{border:1px solid var(--line);border-radius:8px;background:var(--panel);margin-bottom:8px}
.rd summary{font-size:14px;color:var(--text)}
.rd .tablewrap{border:0;border-top:1px solid var(--line);border-radius:0}
.kp{width:100%;border-collapse:collapse;font-size:13px}
.kp th{font-size:11px;color:var(--muted);text-align:left;padding:4px 6px 4px 0}
.kp td{padding:5px 6px 5px 0;border-top:1px solid var(--line);vertical-align:top}
.kp th.num,.kp td.num{text-align:right}
.kp .sep td{font:700 11px "Barlow Condensed",sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);padding-top:10px}
.standings td .chip{margin-left:6px}
`;
  // The keeper report follows this site's own leagues' keeper rules, so guest leagues leave it out.
  const keeperSection = ctx.keeperReport === false ? '' : `<section id="keepers">
  <h2>Keeper <em>report</em></h2>
  <p class="sub">What it would cost to keep each player next year, and who looks like the best value at that price.</p>
  <div class="note-box"><b>The rules this uses.</b> A kept player costs a pick three rounds earlier than the round he went in this year. A player nobody drafted counts as a ${ordinal(draft.rounds + 1)}-rounder, so he costs a ${ordinal(draft.rounds - 2)}. If a team's two keepers land in the same round, one takes that round and the other takes the round before, owner's choice (marked *). Players taken in the first three rounds are listed separately, since three rounds earlier would be before the draft starts.</div>
  <p class="fine" style="margin-bottom:16px">Value is judged on this season's scoring, at a full-season pace for players who missed games. It knows nothing about age, contracts or next year's depth chart. Defenses are left out of the recommendations.</p>
  <div class="cards">${keeperCards}</div>
</section>`;
  return subShell('draft', {
    title: 'Draft and keepers', h1: 'Draft and keepers', flag: `${data.season} draft · graded with hindsight`,
    lede: 'Who won draft night, who would like a do-over, and who is worth keeping for next year.',
    description: `${ctx.league} draft report: team grades, steals, busts and the keeper costs for next season.`,
    sections: graded ? [['grades', 'Draft grades'], ['steals', 'Steals'], ['busts', 'Busts'], ...(ctx.keeperReport === false ? [] : [['keepers', 'Keepers']]), ['board', 'Draft board']] : [['grades', 'Draft grades'], ['board', 'Draft board']],
    extraCss: css,
    body: !graded ? `
<section id="grades">
  <h2>Draft <em>grades</em></h2>
  <p class="note-box">Grades, steals, busts and the keeper report arrive after week 4, once the picks have had a chance to prove something. The Boaters' A+ has been entered in advance.</p>
</section>
<section id="board">
  <h2>Draft <em>board</em></h2>
  <p class="sub">Every pick, round by round.</p>
  ${board}
</section>` : `
<section id="grades">
  <h2>Draft <em>grades</em></h2>
  <p class="sub">Each pick is compared with what picks around that spot went on to score. Graded on a curve, with one exception that needs no explaining.</p>
  <div class="tablewrap"><table class="standings" style="min-width:680px">
    <thead><tr><th>Grade</th><th>Team</th><th>Best pick</th><th>Biggest miss</th></tr></thead>
    <tbody>${gradeRows}</tbody>
  </table></div>
</section>
<section id="steals">
  <h2>The <em>steals</em></h2>
  <p class="sub">The ten picks that most outplayed where they were taken.</p>
  ${pickTable(steals)}
</section>
<section id="busts">
  <h2>The <em>busts</em></h2>
  <p class="sub">Early picks that returned the least. Injuries count, because fantasy football is not fair.</p>
  ${pickTable(busts)}
</section>
${keeperSection}
<section id="board">
  <h2>Draft <em>board</em></h2>
  <p class="sub">Every pick, with what it scored. Finish is the player's rank at his position, from ESPN.</p>
  ${board}
</section>`,
  });
}
