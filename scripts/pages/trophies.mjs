// Trophy room: the champion and podium, season awards, the Hall of Shame, and the banners
// from past seasons. Before the season ends, the awards show who is leading each race.
// House rule: the Boaters can win awards but are never inducted into the Hall of Shame.
import { esc, fmt, ordinal, numberWord } from '../lib/core.mjs';

const POS = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'D/ST' };

export function trophyPage({ m, ctx, u, cards, draft, subShell }) {
  const { data, name, isHero, heroId: HERO, pts, starters, rec, standings, openWeek } = m;
  const { champion, place, finalOrder, games } = ctx;
  const B = id => `<b>${esc(name(id))}</b>`;
  const lastDone = Math.min(openWeek - 1, m.lastWeek);
  const done = champion != null;
  const finals = games.filter(g => g.status === 'final');

  // ---------- Champion ----------
  const byPlace = n => [...place].find(([, p]) => p === n)?.[0] ?? null;
  const podium = [2, 3, 4].map(n => [n, byPlace(n)]).filter(([, id]) => id != null);
  const alive = games.filter(g => g.status !== 'final' && g.week >= 16 && g.aTeam != null && g.bTeam != null);
  const champBlock = done ? `<div class="champ ${isHero(champion) ? 'me' : ''}">
      <div class="champ-k">${data.season} champion</div>
      <div class="champ-n">${u.logo(champion)}<span>${esc(name(champion))}</span></div>
      <p>${isHero(champion) ? 'As foretold. The trophy has been informed and is thrilled.' : `Congratulations to ${esc(name(champion))}, who will be allowed to hold the trophy until the Boaters' review of the season is complete.`}</p>
    </div>
    ${podium.length ? `<div class="facts" style="margin-top:14px">${podium.map(([n, id]) => `<div class="fact"><div class="k">${['', '', 'Runner-up', 'Third place', 'Fourth place'][n]}</div><div class="v" style="font-size:24px;color:${isHero(id) ? 'var(--boat2)' : '#fff'}">${esc(name(id))}</div><div class="d">${isHero(id) ? (n === 3 ? 'Third place, first in merit.' : 'Listed here pending review.') : ['', '', 'One game short.', 'Won the game nobody wants to play in.', 'Lost the game nobody wants to play in.'][n]}</div></div>`).join('')}</div>` : ''}`
    : `<div class="champ"><div class="champ-k">${data.season} champion</div><div class="champ-n"><span>To be decided</span></div>
      <p>The trophy is still in its case. ${alive.length ? `Still playing for it: ${[...new Set(alive.flatMap(g => [g.aTeam, g.bTeam]))].map(B).join(', ')}.` : 'It gets handed out after week 17.'}</p></div>`;

  // ---------- Season awards ----------
  const started = new Map(); // player id -> points scored while in a starting lineup
  const playerGames = [];
  for (let w = 1; w <= lastDone; w++) {
    for (const t of data.teams) {
      for (const p of starters(w, t.id)) {
        const s = started.get(`${p.id}-${t.id}`) ?? { id: p.id, name: p.name, pos: p.pos, teamId: t.id, pts: 0, games: 0 };
        s.pts += p.pts; s.games++;
        started.set(`${p.id}-${t.id}`, s);
        playerGames.push({ ...p, week: w, teamId: t.id });
      }
    }
  }
  const totals = data.teams.map(t => ({ id: t.id, total: Array.from({ length: lastDone }, (_, i) => pts(i + 1, t.id)).reduce((s, x) => s + x, 0) })).sort((a, b) => b.total - a.total);
  const teamWeeks = [];
  for (let w = 1; w <= lastDone; w++) for (const g of data.schedule.filter(s => s.week === w)) for (const id of [g.home, g.away]) teamWeeks.push({ week: w, id, pts: pts(w, id) });
  const mvp = [...started.values()].sort((a, b) => b.pts - a.pts)[0];
  const bestGame = [...playerGames].sort((a, b) => b.pts - a.pts)[0];
  const bestWeek = [...teamWeeks].sort((a, b) => b.pts - a.pts)[0];
  const draftedIds = new Set((data.draft ?? []).map(p => p.id));
  const pickup = [...started.values()].filter(s => !draftedIds.has(s.id) && s.pos !== 16 && s.pos !== 5).sort((a, b) => b.pts - a.pts)[0];
  const coach = [...cards.season.values()].filter(s => !isHero(s.id)).sort((a, b) => b.eff - a.eff)[0];
  // Draft picks can't be judged until there is some season to judge them on.
  const draftReady = draft && lastDone >= 4;
  const steal = draftReady ? [...draft.picks].sort((a, b) => b.surplus - a.surplus)[0] : null;
  const lucky = [...rec.values()].filter(r => !isHero(r.id)).sort((a, b) => b.luck - a.luck)[0];

  const awards = [];
  awards.push(['The Showboater Award', esc(name(HERO)), 'For general excellence. Awarded every year by this website to the Showboaters. The vote was unanimous. There was one voter.', true]);
  if (mvp) awards.push(['Most valuable player', esc(mvp.name), `${fmt(mvp.pts)} points in ${mvp.games} starts for ${B(mvp.teamId)}. ${isHero(mvp.teamId) ? 'Scouted personally by the Boaters, who know talent.' : 'The rest of that roster should send a card.'}`]);
  if (totals[0] && lastDone >= 1) awards.push(['Scoring title', esc(name(totals[0].id)), `${fmt(totals[0].total)} points through week ${lastDone}, the most in the league${totals[1] ? `, ${fmt(totals[0].total - totals[1].total)} clear of ${esc(name(totals[1].id))}` : ''}.`]);
  if (bestWeek) awards.push(['Best week', esc(name(bestWeek.id)), `${fmt(bestWeek.pts)} points in week ${bestWeek.week}. Nobody has topped it.`]);
  if (bestGame) awards.push(['Best single game', esc(bestGame.name), `${fmt(bestGame.pts)} points for ${B(bestGame.teamId)} in week ${bestGame.week}.`]);
  if (coach) awards.push(['Coach of the year', esc(name(HERO)), `By acclamation. On the numbers, ${B(coach.id)} set the sharpest lineups, scoring ${(coach.eff * 100).toFixed(1)}% of what was possible. The committee thanks them for their interest.`, true]);
  if (draftReady && draft.teams[0]) awards.push(['Best draft', esc(name(draft.teams[0].id)), `Got the most out of draft night${draft.teams[0].best ? `, led by ${esc(draft.teams[0].best.name)} in round ${draft.teams[0].best.round}` : ''}.`]);
  if (steal) awards.push(['Steal of the draft', esc(steal.name), `Round ${steal.round}, pick ${steal.pick}, by ${B(steal.teamId)}. ${fmt(steal.pts)} points${steal.rank ? ` and ${POS[steal.pos] ?? ''}${steal.rank} on the season` : ''}.`]);
  if (pickup) awards.push(['Pickup of the year', esc(pickup.name), `Went undrafted, then scored ${fmt(pickup.pts)} points in ${pickup.games} starts for ${B(pickup.teamId)}.`]);
  if (lucky && lucky.luck > 0.5) awards.push(['Horseshoe award', esc(name(lucky.id)), `Won ${fmt(lucky.luck)} more games than their scoring earned. The schedule did the rest.`]);

  // ---------- Hall of Shame ----------
  const shame = [];
  const low = teamWeeks.filter(x => !isHero(x.id)).sort((a, b) => a.pts - b.pts)[0];
  if (low) shame.push(['Lowest score', esc(name(low.id)), `${fmt(low.pts)} points in week ${low.week}. A full lineup was reportedly involved.`]);
  const beating = finals.filter(g => !isHero(g.loser)).map(g => ({ g, margin: Math.abs(g.aPts - g.bPts) })).sort((a, b) => b.margin - a.margin)[0];
  if (beating) shame.push(['Worst beating', esc(name(beating.g.loser)), `Lost to ${B(beating.g.winner)} by ${fmt(beating.margin)} in week ${beating.g.week}, ${fmt(Math.max(beating.g.aPts, beating.g.bPts))}–${fmt(Math.min(beating.g.aPts, beating.g.bPts))}.`]);
  const allCards = Object.values(cards.weeks).flat().filter(c => !isHero(c.id));
  const benchWeek = [...allCards].sort((a, b) => b.left - a.left)[0];
  if (benchWeek) shame.push(['Most points left on the bench', esc(name(benchWeek.id)), `${fmt(benchWeek.left)} points sat unused in week ${benchWeek.week}${benchWeek.cost ? ', in a game they lost by less than that' : ''}.`]);
  const swap = allCards.filter(c => c.swap).sort((a, b) => b.swap.gain - a.swap.gain)[0];
  if (swap) shame.push(['Worst lineup decision', esc(name(swap.id)), `Week ${swap.week}: started ${esc(swap.swap.out)} (${fmt(swap.swap.outPts)}) and benched ${esc(swap.swap.in)} (${fmt(swap.swap.inPts)}).`]);
  const costly = [...cards.season.values()].filter(s => !isHero(s.id) && s.costly >= 2).sort((a, b) => b.costly - a.costly)[0];
  if (costly) shame.push(['Self-inflicted losses', esc(name(costly.id)), `Lost ${numberWord(costly.costly)} games by fewer points than they left on their own bench.`]);
  const bust = draftReady ? draft.picks.filter(p => p.round <= 3 && !isHero(p.teamId)).sort((a, b) => a.surplus - b.surplus || a.pick - b.pick)[0] : null;
  if (bust) shame.push(['Draft bust', esc(bust.name), `Round ${bust.round}, pick ${bust.pick}, by ${B(bust.teamId)}. ${fmt(bust.pts)} points all season.`]);
  let skid = null;
  for (const r of rec.values()) {
    if (isHero(r.id)) continue;
    let run = 0, best = 0;
    for (const x of r.results) { run = x === 'L' ? run + 1 : 0; best = Math.max(best, run); }
    if (!skid || best > skid.n) skid = { id: r.id, n: best };
  }
  if (skid && skid.n >= 3) shame.push(['Longest losing streak', esc(name(skid.id)), `${numberWord(skid.n)[0].toUpperCase() + numberWord(skid.n).slice(1)} losses in a row during the regular season.`]);
  const spoon = [...standings].reverse().find(r => !isHero(r.id));
  if (spoon && m.regSeasonDone) shame.push(['Wooden spoon', esc(name(spoon.id)), `Finished the regular season ${m.recStr(spoon.id)}, ${ordinal(spoon.seed)} of ${standings.length}.`]);

  const grid = list => `<div class="facts awards">${list.map(([k, who, text, me]) => `<div class="fact ${me ? 'me' : ''}"><div class="k">${esc(k)}</div><div class="v">${who}</div><div class="d">${text}</div></div>`).join('')}</div>`;

  // ---------- Banners ----------
  const past = (ctx.history?.seasons ?? []).filter(s => s.champion != null).sort((a, b) => b.year - a.year);
  const titles = new Map();
  for (const s of past) if (s.champion) titles.set(s.champion, [...(titles.get(s.champion) ?? []), s.year]);
  if (done) titles.set(champion, [data.season, ...(titles.get(champion) ?? [])]);
  const titleRows = [...titles].sort((a, b) => (isHero(b[0]) - isHero(a[0])) || b[1].length - a[1].length);
  const bannerSection = past.length ? `<section id="banners">
  <h2>The <em>banners</em></h2>
  <p class="sub">League champions since ${past.at(-1).year}, under the names their teams go by today.</p>
  <div class="tablewrap"><table class="standings" style="min-width:460px">
    <thead><tr><th>Team</th><th>Titles</th><th>Years</th></tr></thead>
    <tbody>${titleRows.map(([id, years]) => `<tr class="${isHero(id) ? 'me' : ''}"><td><span class="team">${u.logo(id)}${esc(name(id))}</span></td><td>${years.length}</td><td>${years.sort((a, b) => b - a).join(', ')}</td></tr>`).join('')}</tbody>
  </table></div>
  <div class="tablewrap" style="margin-top:14px"><table class="standings" style="min-width:460px">
    <thead><tr><th>Season</th><th>Champion</th><th>Runner-up</th></tr></thead>
    <tbody>${done ? `<tr class="${isHero(champion) ? 'me' : ''}"><td>${data.season}</td><td>${esc(name(champion))}</td><td>${byPlace(2) != null ? esc(name(byPlace(2))) : ''}</td></tr>` : ''}${past.map(s => `<tr class="${s.champion === HERO ? 'me' : ''}"><td>${s.year}</td><td>${s.champion ? esc(name(s.champion)) : '<span class="st meh">A team no longer in the league</span>'}</td><td>${s.runnerUp ? esc(name(s.runnerUp)) : s.runnerUp === 0 ? '<span class="st meh">A team no longer in the league</span>' : ''}</td></tr>`).join('')}</tbody>
  </table></div>
  <p class="fine">From ESPN's records. In seasons played under the league's own playoff format, the champion is worked out from the week 16 and 17 scores.</p>
</section>` : '';

  // ---------- Final standings ----------
  const finalSection = done && finalOrder?.length ? `<section id="final">
  <h2>Final <em>standings</em></h2>
  <p class="sub">How the ${data.season} season finished.</p>
  <div class="tablewrap"><table class="standings" style="min-width:520px">
    <thead><tr><th>Place</th><th>Team</th><th>Regular season</th><th>How it ended</th></tr></thead>
    <tbody>${finalOrder.map((f, i) => `<tr class="${isHero(f.id) ? 'me' : ''}"><td>${i + 1}</td><td><span class="team">${u.logo(f.id)}${esc(name(f.id))}</span></td><td>${m.recStr(f.id)}</td><td>${esc(f.label)}</td></tr>`).join('')}</tbody>
  </table></div>
</section>` : '';

  const css = `
.champ{background:linear-gradient(150deg,#3a3208,#1a251d 55%);border:2px solid var(--flag);border-radius:10px;padding:22px 24px;margin-top:8px}
.champ.me{background:linear-gradient(150deg,#12234a,#0f1a2c 55%);border-color:var(--boat)}
.champ-k{font:700 15px "Barlow Condensed",sans-serif;letter-spacing:.2em;text-transform:uppercase;color:var(--flag)}
.champ-n{display:flex;align-items:center;gap:14px;font:400 clamp(32px,7vw,64px)/1.05 Anton,sans-serif;text-transform:uppercase;font-style:italic;color:#fff;margin:6px 0 8px}
.champ-n .logo{width:56px;height:56px}
.champ p{margin:0;color:var(--soft);font-size:16px;max-width:70ch}
.champ p b{color:var(--text)}
.fact.me{border-color:var(--boat);box-shadow:0 0 0 1px var(--boat)}
.fact.me .v{color:var(--boat2)}
.shame .fact{border-top:4px solid var(--red)}
`;
  return subShell('trophies', {
    title: 'Trophy room', h1: 'Trophy room', flag: done ? `${data.season} season · final` : lastDone < 1 ? `${data.season} season` : `${data.season} season · through week ${lastDone}`,
    lede: done ? 'The season is in the books. Here is who gets a trophy, who gets a plaque, and who gets talked about.' : 'The hardware gets handed out after week 17. Until then, here is who is leading each race.',
    description: `${ctx.league} trophy room: the champion, season awards and the Hall of Shame.`,
    sections: [['champion', 'Champion'], ['awards', done ? 'Awards' : 'Award races'], ['shame', 'Hall of Shame'], ...(bannerSection ? [['banners', 'Banners']] : []), ...(finalSection ? [['final', 'Final standings']] : [])],
    extraCss: css,
    body: `
<section id="champion">
  <h2>The <em>champion</em></h2>
  ${champBlock}
</section>
<section id="awards">
  <h2>Season <em>${done ? 'awards' : 'award races'}</em></h2>
  <p class="sub">${done ? 'Final.' : lastDone < 1 ? 'The races start when week 1 is in the books. One award has already been decided.' : `If the season ended today, through week ${lastDone}.`} Players are credited with the points they scored while in a starting lineup.</p>
  ${grid(awards)}
</section>
<section id="shame" class="shame">
  <h2>Hall of <em>Shame</em></h2>
  <p class="sub">${done ? 'The permanent record.' : 'Standings as of today. There is still time to get in.'} The Showboaters are not eligible, by rule.</p>
  ${shame.length ? grid(shame) : '<p class="note-box">Nobody has done anything shameful yet. Give it a week.</p>'}
</section>
${finalSection}
${bannerSection}`,
  });
}
