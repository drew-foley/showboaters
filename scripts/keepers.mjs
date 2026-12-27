// Keepers and Sleepers page. A standard ESPN league: 14-week regular season, then a
// six-team playoff in weeks 15-17 with the top two seeds on a bye and no reseeding.
// The semifinal losers play each other in week 17 for third place.
import { loadLeague, ui, shell, boatersBlock, titleOdds, boaterFacts, esc, fmt, cap, numberWord, ordinal, LAST_WEEK } from './lib/core.mjs';
import { createNarrator } from './lib/narrative.mjs';
import { buildMatchups } from './matchups.mjs';
import { createExtras } from './extras.mjs';

export function buildKeepers(root, stories, base, extras) {
  const m = loadLeague(root, 'keepers', { heroId: 1 });
  const { data, teams, name, pts, isHero, heroId: HERO, openWeek, cur, standings, seedOf, rec, regGames, winnerOf, gamesPlayed, regSeasonDone, regWeeks, projected } = m;
  const u = ui(m, base);
  const N = data.teams.length, SPOTS = data.playoffTeams;
  const weeksLeft = Math.max(0, regWeeks - gamesPlayed);

  // ---------- Games ----------
  const statusOf = (week, a, b) => week < openWeek ? 'final' : week === openWeek && (pts(week, a) > 0 || pts(week, b) > 0) ? 'live' : 'upcoming';
  function finish(g) {
    g.aPts = pts(g.week, g.aTeam); g.bPts = pts(g.week, g.bTeam);
    g.status = statusOf(g.week, g.aTeam, g.bTeam);
    if (g.status === 'final') {
      const aWins = g.aPts === g.bPts ? seedOf(g.aTeam) < seedOf(g.bTeam) : g.aPts > g.bPts;
      g.winner = aWins ? g.aTeam : g.bTeam; g.loser = aWins ? g.bTeam : g.aTeam;
    }
    return g;
  }
  const regWeekGames = week => data.schedule.filter(s => s.week === week && week <= regWeeks)
    .map(s => finish({ id: `w${week}-${Math.min(s.home, s.away)}-${Math.max(s.home, s.away)}`, week, aTeam: s.home, bTeam: s.away, label: 'Regular season', kind: 0 }));

  // Playoff bracket, from the seeds as they stand (final once the regular season ends).
  const seedTeam = n => standings[n - 1].id;
  const bracket = [
    { id: 'F1', week: 15, title: 'Quarterfinal', a: { seed: 4 }, b: { seed: 5 }, win: 'faces the 1 seed in the semifinals', lose: 'is eliminated' },
    { id: 'F2', week: 15, title: 'Quarterfinal', a: { seed: 3 }, b: { seed: 6 }, win: 'faces the 2 seed in the semifinals', lose: 'is eliminated' },
    { id: 'F3', week: 16, title: 'Semifinal', a: { seed: 1 }, b: { w: 'F1', ph: 'Winner of 4 v 5' }, win: 'plays for the championship', lose: 'plays for third place' },
    { id: 'F4', week: 16, title: 'Semifinal', a: { seed: 2 }, b: { w: 'F2', ph: 'Winner of 3 v 6' }, win: 'plays for the championship', lose: 'plays for third place' },
    { id: 'F5', week: 17, title: 'Championship', a: { w: 'F3', ph: 'Semifinal winner' }, b: { w: 'F4', ph: 'Semifinal winner' }, win: 'is the league champion', lose: 'finishes second' },
    { id: 'F6', week: 17, title: 'Third place', a: { l: 'F3', ph: 'Semifinal loser' }, b: { l: 'F4', ph: 'Semifinal loser' }, win: 'finishes third', lose: 'finishes fourth' },
  ];
  const byId = new Map(bracket.map(g => [g.id, g]));
  const eliminated = new Map(); // teamId -> week knocked out of the title race
  const place = new Map(); // teamId -> final finishing place, for the top four
  let champion = null;
  for (const g of bracket) {
    const res = slot => slot.seed ? seedTeam(slot.seed) : (slot.w ? byId.get(slot.w).winner : byId.get(slot.l).loser) ?? null;
    g.aTeam = res(g.a); g.bTeam = res(g.b);
    g.ready = g.aTeam != null && g.bTeam != null;
    g.status = 'upcoming'; g.label = 'Playoffs';
    g.kind = 1;
    if (!g.ready || !regSeasonDone) continue;
    finish(g);
    if (g.status !== 'final') continue;
    if (g.id === 'F6') { place.set(g.winner, 3); place.set(g.loser, 4); continue; }
    eliminated.set(g.loser, g.week);
    if (g.id === 'F5') { champion = g.winner; place.set(g.winner, 1); place.set(g.loser, 2); }
  }
  if (regSeasonDone) for (const r of standings.slice(SPOTS)) eliminated.set(r.id, regWeeks);

  const heroIn = g => g.aTeam != null && g.bTeam != null && (isHero(g.aTeam) || isHero(g.bTeam));
  const narratorOptions = {
    after: (g, f) => g.week <= regWeeks && f.l !== HERO ? `${esc(name(f.w))} is ${m.recordThrough(f.w, g.week)}; ${esc(name(f.l))} is ${m.recordThrough(f.l, g.week)}.` : '',
  };
  const narrator = createNarrator(m, stories, narratorOptions);
  // Each game is written up once, so every page that shows it tells the same story.
  const told = new Map();
  const tell = (g, by = narrator) => { if (!told.has(g.id)) told.set(g.id, { headline: by.headline(g), text: by.story(g), tags: by.tags(g) }); return told.get(g.id); };

  // Every game of the season in one list, for the extra pages.
  const allReg = [];
  for (let w = 1; w <= gamesPlayed; w++) allReg.push(...regWeekGames(w));
  for (const g of bracket) { g.kind = 1; g.label = `Playoffs${g.title ? ' · ' + g.title : ''}`; }
  const heroFinish = (id, label, i) => (isHero(id) && i > 0 ? (i === 2 ? 'Third place, first in merit' : 'Robbed') : label);
  const finalOrder = champion == null ? null : (() => {
    const top = [1, 2, 3, 4].map(n => [...place].find(([, p]) => p === n)?.[0]).filter(x => x != null)
      .map((id, i) => ({ id, label: heroFinish(id, ['Champion', 'Runner-up', 'Won the third-place game', 'Lost the third-place game'][i], i) }));
    const qf = ['F1', 'F2'].map(id => byId.get(id).loser).filter(x => x != null).sort((a, b) => seedOf(a) - seedOf(b)).map(id => ({ id, label: heroFinish(id, 'Lost in the quarterfinals', 5) }));
    const placed = new Set([...top, ...qf].map(x => x.id));
    return [...top, ...qf, ...standings.filter(r => !placed.has(r.id)).map(r => ({ id: r.id, label: heroFinish(r.id, 'Missed the playoffs', 5) }))];
  })();
  const ctx = {
    league: 'Keepers and Sleepers', leaguePath: 'keepers/', ogImage: 'og-keepers.png', stories, nfl: extras.nfl, history: extras.history?.keepers, lines: extras.lines?.keepers,
    games: [...allReg, ...bracket.filter(g => g.ready && regSeasonDone)], champion, place, finalOrder, heroOut: eliminated.has(HERO),
    scenario: {
      tags: [[2, 'First-round bye', 'good'], [SPOTS, 'In the playoffs', 'good'], [99, 'Out', 'out']], cuts: [SPOTS + 1], pairsTitle: 'Week 15 bracket',
      pairs: [['Bye', 1, 0], ['Bye', 2, 0], ['Quarterfinal', 4, 5], ['Quarterfinal', 3, 6]],
      note: 'Six teams make the playoffs and the top two get a week 15 bye.',
    },
  };
  const X = createExtras(m, ctx);

  // ---------- Story cards ----------
  // The Boaters' projection gets the treatment it deserves. ESPN's number stays visible.
  const boost = p => p * 1.45 + 24;
  function projRow(g) {
    const pa = projected(g.week, g.aTeam), pb = projected(g.week, g.bTeam);
    if (g.status !== 'upcoming' || !(pa > 0 && pb > 0)) return '';
    const show = (id, p) => isHero(id) ? `<b class="boost">${fmt(boost(p))}*</b>` : `<b>${fmt(p)}</b>`;
    return `<div class="proj"><span>Projected: ${show(g.aTeam, pa)} – ${show(g.bTeam, pb)}</span>${heroIn(g) ? `<span>*ESPN says ${fmt(isHero(g.aTeam) ? pa : pb)}. ESPN has been wrong before.</span>` : '<span>ESPN projection</span>'}</div>`;
  }
  function rows(g) {
    const one = (id, mine, theirs, slot) => id == null ? u.row({ id: null, placeholder: slot.ph })
      : u.row({ id, seed: seedOf(id), score: g.status === 'upcoming' ? '' : mine, cls: g.status === 'final' ? (g.winner === id ? 'won' : 'lost') : g.status === 'live' && mine > theirs ? 'leading' : '' });
    return one(g.aTeam, g.aPts, g.bPts, g.a) + one(g.bTeam, g.bPts, g.aPts, g.b);
  }
  const story = g => { const t = tell(g); return u.storyCard({
    label: g.label, labelCls: g.kind === 1 ? 'tag-final' : '', tags: t.tags, status: g.status,
    rows: rows(g), extra: projRow(g) + X.probRow(g) + X.oddsBlock(g), headline: t.headline, text: t.text, week: g.week, a: g.aTeam, b: g.bTeam, hero: heroIn(g), more: `matchups/#g-${g.id}`,
    share: g.status === 'final' ? `results/${g.id}/` : '',
  }); };
  const gamesIn = week => week <= regWeeks ? regWeekGames(week) : bracket.filter(g => g.week === week && g.ready && regSeasonDone);
  const thisWeek = Math.min(openWeek, LAST_WEEK);
  const thisGames = openWeek <= LAST_WEEK ? gamesIn(thisWeek) : [];
  const lastGames = openWeek > 1 ? gamesIn(openWeek - 1).filter(g => g.status === 'final') : [];
  const liveNow = thisGames.some(g => g.status === 'live');
  ctx.thisGames = thisGames; ctx.lastGames = lastGames;

  const recapLead = narrator.lead('recap', openWeek - 1);
  const previewLead = narrator.lead('preview', thisWeek);
  const weekAwards = u.awards(narrator.awards(openWeek - 1, lastGames));
  const recapSection = lastGames.length ? `<section id="recap">
  <h2>Week ${openWeek - 1} <em>recap</em></h2>
  <p class="sub">What just happened, with only the appropriate amount of bias.</p>
  ${recapLead ? `<p class="lead">${recapLead}</p>` : ''}
  <div class="grid">${lastGames.map(story).join('')}</div>
  ${weekAwards ? `<h3><span class="dot"></span>Week ${openWeek - 1} hardware</h3><p class="sub">Awards nobody campaigned for.</p>${weekAwards}` : ''}
</section>` : '';
  const thisSection = thisGames.length ? `<section id="week">
  <h2>${liveNow ? `Week ${thisWeek} <em>live</em>` : `Up next <em>week ${thisWeek}</em>`}</h2>
  <p class="sub">${liveNow ? 'Scores can still change until the week goes final.' : regSeasonDone ? (thisWeek === 17 ? 'One game for the trophy, one for third place.' : 'Win or go home.') : `${cap(numberWord(weeksLeft))} ${weeksLeft === 1 ? 'week' : 'weeks'} left before the playoffs. Projections are ESPN's, with one adjustment in the interest of accuracy.`}</p>
  ${previewLead && !liveNow ? `<p class="lead">${previewLead}</p>` : ''}
  <div class="grid">${thisGames.map(story).join('')}</div>
</section>` : '';

  // ---------- Playoff picture ----------
  const espn = id => teams.get(id);
  const hasOdds = !regSeasonDone && data.teams.some(t => t.playoffPct != null);
  const clinchedSet = new Set(data.teams.filter(t => /PLAYOFF|BYE|DIVISION/i.test(t.clinch ?? '') || t.playoffPct === 1).map(t => t.id));
  function outlook(id) {
    if (champion === id) return { cls: 'good', text: 'Champion' };
    const pl = place.get(id), f6 = byId.get('F6');
    if (pl) return isHero(id) ? { cls: 'good', text: pl === 3 ? 'Third place, first in merit' : 'Robbed' } : { cls: pl <= 3 ? 'good' : 'meh', text: ['', '', 'Runner-up', 'Finished third', 'Finished fourth'][pl] };
    if (regSeasonDone && f6.ready && (f6.aTeam === id || f6.bTeam === id)) return isHero(id) ? { cls: 'good', text: 'Robbed, with one game left' } : { cls: 'warn', text: 'Playing for third place' };
    if (eliminated.has(id)) return isHero(id) ? { cls: 'good', text: 'Robbed' } : { cls: 'out', text: regSeasonDone && eliminated.get(id) === regWeeks ? 'Missed the playoffs' : `Eliminated in week ${eliminated.get(id)}` };
    if (regSeasonDone) return { cls: 'good', text: `In the playoffs as the ${seedOf(id)} seed` };
    if (isHero(id)) return { cls: 'good', text: clinchedSet.has(id) ? 'Clinched, obviously' : 'A formality' };
    const p = espn(id).playoffPct;
    if (clinchedSet.has(id)) return { cls: 'good', text: 'Clinched' };
    if (p == null) return { cls: 'meh', text: seedOf(id) <= SPOTS ? 'In position' : 'On the outside' };
    if (p >= 0.95) return { cls: 'good', text: 'All but in' };
    if (p >= 0.6) return { cls: 'good', text: 'In good shape' };
    if (p >= 0.35) return { cls: 'warn', text: 'Coin flip' };
    if (p >= 0.1) return { cls: 'meh', text: 'Needs help' };
    if (p > 0) return { cls: 'out', text: 'Needs a miracle' };
    return { cls: 'out', text: 'Eliminated' };
  }
  const pctCell = id => {
    const p = espn(id).playoffPct;
    if (p == null) return '';
    const shown = isHero(id) ? 100 : p * 100;
    const label = p === 1 ? '100%' : isHero(id) ? '100%*' : p >= 0.995 ? '99.9%' : p < 0.01 && p > 0 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`;
    return `<span class="pbar"><i style="width:${Math.max(shown, 1)}%"></i></span>${label}`;
  };
  const heroEspnPct = espn(HERO).playoffPct;
  const BG = id => { const g = byId.get(id); return u.gameCard({ title: g.title, status: g.status, rows: rows(g), hero: heroIn(g) }); };
  const flag = w => (regSeasonDone && w === openWeek ? (cur === openWeek ? 'now' : 'next') : '');
  const bracketTree = u.tree([
    { title: 'Week 15 · quarterfinals', flag: flag(15), slots: [
      u.infoCard('1 seed', 'Bye', u.row({ id: seedTeam(1), seed: 1 }), 'prize'), BG('F1'), BG('F2'),
      u.infoCard('2 seed', 'Bye', u.row({ id: seedTeam(2), seed: 2 }), 'prize')] },
    { title: 'Week 16 · semifinals', flag: flag(16), slots: [BG('F3'), BG('F4')] },
    { title: 'Week 17 · championship', flag: flag(17), solo: true, slots: [BG('F5')] },
    { title: 'Champion', slots: [u.infoCard('League champion', '', u.row({ id: champion, placeholder: 'To be decided' }), 'prize')] },
  ]);

  // Third place: the two semifinal losers meet in week 17.
  const third = byId.get('F6');
  const thirdTree = `<div class="tree-label">Third place</div><div class="third">${u.tree([
    { title: 'Week 16 losers', solo: true, slots: [u.infoCard('Semifinal losers', '', u.row({ id: regSeasonDone ? third.aTeam : null, placeholder: 'Semifinal loser' }) + u.row({ id: regSeasonDone ? third.bTeam : null, placeholder: 'Semifinal loser' }), 'drop')] },
    { title: 'Week 17 · third place', flag: flag(17), slots: [BG('F6')] },
  ])}</div>`;

  const pictureSection = `<section id="playoffs">
  <h2>Playoff <em>${regSeasonDone ? 'bracket' : 'picture'}</em></h2>
  <p class="sub">${regSeasonDone ? 'Six teams, top two seeds on a bye, no reseeding. The semifinal losers play for third place in week 17.' : `Six teams make it and the top two get a week 15 bye. The yellow line is the cut. Odds are ESPN's simulation${hasOdds ? ', with one correction' : ''}.`}</p>
  ${regSeasonDone ? '' : `<div class="tablewrap"><table class="standings">
    <thead><tr><th>Seed</th><th>Team</th><th>Record</th><th class="num">Points for</th>${hasOdds ? '<th>Playoff odds</th><th>Projected finish</th>' : ''}<th>Outlook</th></tr></thead>
    <tbody>${standings.map(r => { const o = outlook(r.id), t = espn(r.id); return `<tr class="${r.seed === SPOTS + 1 ? 'cut' : ''} ${isHero(r.id) ? 'me' : ''}"><td>${r.seed}</td><td><span class="team">${u.logo(r.id)}${esc(name(r.id))}</span></td><td>${m.recStr(r.id)}</td><td class="num">${fmt(r.pf)}</td>${hasOdds ? `<td>${pctCell(r.id)}</td><td>${t.projWins != null ? `${t.projWins}-${t.projLosses}` : ''}</td>` : ''}<td><span class="st ${o.cls}">${esc(o.text)}</span></td></tr>`; }).join('')}</tbody>
  </table></div>
  ${hasOdds && heroEspnPct != null && heroEspnPct < 1 ? `<p class="fine">*ESPN says ${(heroEspnPct * 100).toFixed(1)}% for the Showboaters. We rounded up, out of respect.</p>` : ''}
  <h3 style="--c:var(--orange)"><span class="dot"></span>If the playoffs started today</h3>
  <p class="sub">The bracket with the current seeds. It will move over the last ${weeksLeft === 1 ? 'week' : `${numberWord(weeksLeft)} weeks`}.</p>`}
  ${bracketTree}
  ${thirdTree}
</section>`;

  // ---------- Team by team ----------
  const paRank = new Map([...rec.values()].sort((a, b) => b.pa - a.pa).map((r, i) => [r.id, i + 1]));
  const leagueLow = Math.min(...[...rec.values()].filter(r => !isHero(r.id)).map(r => r.low));
  function report(r) {
    const hw = narrator.teamReport(r.id, openWeek);
    if (hw) return hw;
    const all = `${r.allW}-${r.allL}`;
    if (isHero(r.id)) {
      return `Elite in every phase. ${m.recStr(r.id)}, a ${fmt(r.high)}-point ceiling that other teams can only read about, and ${r.l} ${r.l === 1 ? 'loss' : 'losses'} that film review has classified as scheduling accidents. The standard everyone else is chasing.`;
    }
    if (r.pfRank === 1 && r.w <= r.l + 1) return `Leads the league in scoring with ${fmt(r.pf)} and has a ${m.recStr(r.id)} record to show for it.${paRank.get(r.id) === 1 ? ' Also leads the league in points allowed, which explains a lot.' : ''}`;
    const lowWeek = r.scores.indexOf(r.low) + 1;
    if (r.seed === 1) return `The team to beat, a phrase the Boaters consider a to-do list. ${m.recStr(r.id)} and ${all} against the whole league.`;
    if (r.luck >= 1.5) return `Winning more than the points say they should: ${m.recStr(r.id)} on the field, ${all} in all-play. The schedule sends its regards.`;
    if (r.luck <= -1.5) return `Better than the record. ${all} in all-play says this is a good team having a bad time.`;
    if (r.streak?.type === 'W' && r.streak.n >= 3) return `Winners of ${r.streak.n} straight and peaking at the right time.`;
    if (r.streak?.type === 'L' && r.streak.n >= 3) return `Losers of ${r.streak.n} straight. The wheels have left the bus.`;
    if (r.seed >= N - 1) return `Playing for pride and draft position. Mostly draft position.`;
    if (r.seed <= 3) return `Near the top at ${m.recStr(r.id)} and looking over its shoulder at a certain team in blue. ${ordinal(r.pfRank)} in scoring, which is not what the record promised.`;
    if (r.low === leagueLow) return `Owns the lowest score of the season, ${fmt(r.low)} in week ${lowWeek}, and has been living it down ever since. Still mathematically alive, which says more about the league than the team.`;
    if (r.allPct >= 0.55 && r.w <= r.l) return `Scores like a contender (${fmt(r.pf)}, ${ordinal(r.pfRank)} in the league) and wins like a coin flip (${m.recStr(r.id)}). ${all} in all-play says the record is underselling them.`;
    if (r.allPct < 0.47 && r.w >= r.l) return `At ${m.recStr(r.id)} with a losing all-play record of ${all}. Living right, or at least living lucky.`;
    if (r.high - r.low >= 85) return `Has scored ${fmt(r.high)} and ${fmt(r.low)} this season. Nobody knows which team is showing up, including them.`;
    if (r.pfRank >= N - 2) return `Not much offense (${fmt(r.pf)}, ${ordinal(r.pfRank)} in the league), but the record is hanging in.`;
    return `Perfectly, stubbornly average, which in this league keeps you in the race.`;
  }
  const streakText = r => r.streak ? `${r.streak.type}${r.streak.n}` : '';
  const teamCards = standings.map(r => `<div class="tcard ${isHero(r.id) ? 'me' : ''}">
    <div class="top"><span class="rank">${r.seed}</span>${u.logo(r.id)}<span class="nm">${esc(name(r.id))}</span><span class="rc">${m.recStr(r.id)}</span></div>
    <div class="stats"><div>Points<b>${fmt(r.pf)}</b></div><div>Allowed<b>${fmt(r.pa)}</b></div><div>${isHero(r.id) ? 'Aura' : 'All-play'}<b>${isHero(r.id) ? 'Immense' : `${r.allW}-${r.allL}`}</b></div><div>${isHero(r.id) ? 'Best' : 'High / low'}<b>${isHero(r.id) ? fmt(r.high) : `${Math.round(r.high)} / ${Math.round(r.low)}`}</b></div></div>
    <p>${esc(report(r))}${streakText(r) && !isHero(r.id) ? ` <span class="st meh">Streak: ${streakText(r)}</span>` : ''}</p>
  </div>`).join('');

  // ---------- Boaters Watch ----------
  const hero = rec.get(HERO);
  const heroOut = eliminated.has(HERO), heroChamp = champion === HERO;
  const heroClinched = clinchedSet.has(HERO) || (regSeasonDone && seedOf(HERO) <= SPOTS);
  const betterRecords = [...rec.values()].filter(r => r.w > hero.w).length;
  const bigWin = regGames.filter(g => winnerOf(g)[0] === HERO).map(g => { const [, l, a, b] = winnerOf(g); return { week: g.week, l, a, b, margin: a - b }; }).sort((x, y) => y.margin - x.margin)[0];
  const tiles = [
    [m.recStr(HERO), betterRecords === 0 ? 'the best record in the league, as it should be.' : `the ${ordinal(betterRecords + 1)}-best record in the league, and the best one that matters.`],
  ];
  if (bigWin) tiles.push([`+${fmt(bigWin.margin)}`, `their biggest win: ${fmt(bigWin.a)}–${fmt(bigWin.b)} over ${name(bigWin.l)} in week ${bigWin.week}. A wellness check was requested.`]);
  if (hasOdds && heroEspnPct != null) tiles.push(heroEspnPct >= 1 ? ['100%', 'to make the playoffs, and for once ESPN agrees. Clinched.'] : ['100%*', `to make the playoffs. *ESPN says ${(heroEspnPct * 100).toFixed(1)}%. We rounded up.`]);
  tiles.push([fmt(hero.pf), 'points scored. The Boaters only score what the situation requires.']);
  if (hero.allPct >= 0.6) tiles.push([`${Math.round(hero.allPct * 100)}%`, `of all possible matchups won this season (${hero.allW}-${hero.allL} against the whole league, every week).`]);

  const heroBracketGames = bracket.filter(g => regSeasonDone && heroIn(g));
  const path = [];
  const heroRegGame = week => regWeekGames(week).find(heroIn);
  for (let w = Math.max(1, openWeek - 1); w <= regWeeks; w++) {
    const g = heroRegGame(w);
    if (!g) continue;
    const opp = isHero(g.aTeam) ? g.bTeam : g.aTeam;
    const [hp, op] = isHero(g.aTeam) ? [g.aPts, g.bPts] : [g.bPts, g.aPts];
    path.push(g.status === 'final'
      ? { week: w, label: g.winner === HERO ? 'Handled business' : 'Scheduling accident', detail: g.winner === HERO ? `Beat ${name(opp)} ${fmt(hp)}–${fmt(op)}` : `${name(opp)} scored more, somehow`, state: g.winner === HERO ? 'done' : 'robbed' }
      : { week: w, label: w === regWeeks ? 'Regular-season finale' : 'Regular season', detail: `vs ${name(opp)}`, state: w === openWeek ? 'next' : 'future' });
  }
  for (const [week, label] of [[15, 'Quarterfinal or a bye'], [16, 'Semifinal'], [17, 'Lift the trophy']]) {
    const g = heroBracketGames.find(x => x.week === week);
    const opp = g ? (isHero(g.aTeam) ? g.bTeam : g.aTeam) : null;
    if (g?.status === 'final') {
      const [hp, op] = isHero(g.aTeam) ? [g.aPts, g.bPts] : [g.bPts, g.aPts];
      path.push({ week, label: g.id === 'F6' ? 'Third-place game' : label, detail: g.winner === HERO ? `Beat ${name(opp)} ${fmt(hp)}–${fmt(op)}` : `${name(opp)} scored more, somehow`, state: g.winner === HERO ? 'done' : 'robbed' });
    } else if (!g && week === 15 && regSeasonDone && seedOf(HERO) <= 2) path.push({ week, label: 'First-round bye', detail: 'Earned the week off', state: openWeek > 15 ? 'done' : 'next' });
    else path.push({ week, label: g?.id === 'F6' ? 'Third-place game' : label, detail: g ? `vs ${name(opp)}` : heroOut ? 'Rescheduled for 2027' : '', state: week === openWeek ? 'next' : 'future' });
  }
  const nextGame = thisGames.find(heroIn);
  const nextOpp = nextGame ? name(isHero(nextGame.aTeam) ? nextGame.bTeam : nextGame.aTeam) : null;
  const pctText = heroEspnPct != null ? `${(heroEspnPct * 100).toFixed(1)}%` : null;
  const [headline, blurb] = heroChamp ? ['Champions. As foretold.', 'The Boaters have completed the formality of winning the league. The trophy has been informed and is thrilled.']
    : place.get(HERO) === 3 ? ['Third place. First in merit.', 'The Boaters closed the season with a win and a podium finish. The two teams listed above them have been asked to enjoy it quietly. The 2027 title run has already begun.']
    : heroOut && heroBracketGames.some(g => g.id === 'F6' && g.status !== 'final') ? ['The Boaters were robbed.', 'The semifinal is under review. In the meantime one game remains, for third place, and the Boaters intend to win it by enough to make the point.']
    : heroOut ? ['The Boaters were robbed.', 'The play is under review. The Boaters remain the best team in the league on merit, on film and on this website, and the 2027 title run has already begun.']
    : regSeasonDone ? ['The Boaters are in. Hide your trophies.', `The ${seedOf(HERO)} seed, which is just a number. Three wins at most stand between the Boaters and the champion this league deserves.`]
    : heroClinched ? ['The Boaters are in. Hide your trophies.', `Playoff spot clinched with ${numberWord(weeksLeft)} ${weeksLeft === 1 ? 'week' : 'weeks'} to spare. The only question left is whether they'd like a bye, and they would.`]
    : ['The Boaters are basically in.', `${m.recStr(HERO)}, the ${seedOf(HERO)} seed${pctText ? `, and ESPN puts their playoff odds at ${pctText}, which we have rounded up` : ''}. ${cap(numberWord(weeksLeft))} regular-season ${weeksLeft === 1 ? 'game' : 'games'} left${nextOpp ? `, starting with ${nextOpp}` : ''}, then the part where they collect the trophy.`];
  const contenders = standings.filter(r => !eliminated.has(r.id) && (regSeasonDone || (espn(r.id).playoffPct ?? 1) > 0.01)).map(r => r.id).slice(0, 8);
  const status = outlook(HERO).text;

  const boaters = boatersBlock({
    base, kicker: "Boaters Watch · the people's champion", headline, blurb,
    chips: [[m.recStr(HERO), 'record'], [`${seedOf(HERO)} seed`, 'right now'], [status, '']],
    tiles, path,
    odds: heroOut ? titleOdds(standings.map(r => r.id), HERO, name).slice(0, 8) : champion && !heroChamp ? [] : titleOdds([...new Set([HERO, ...contenders])], HERO, name, { heroChamp }),
    oddsTitle: heroOut ? '2027 title odds' : 'Title odds',
    oddsNote: heroOut ? "As calculated by the Boaters' front office, which has already moved on to next season." : "As calculated by the Boaters' front office, using a proprietary method called wanting it more.",
    facts: boaterFacts(openWeek + 2),
  });

  // ---------- Page ----------
  const clinchedNames = [...clinchedSet].filter(id => !isHero(id)).map(name);
  const phase = champion ? `${name(champion)} are the ${data.season} champions`
    : regSeasonDone ? (thisWeek === 15 ? 'Week 15 · playoff quarterfinals' : thisWeek === 16 ? 'Week 16 · playoff semifinals' : 'Week 17 · championship and third-place game')
    : `Week ${thisWeek} · ${weeksLeft === 1 ? 'last week' : `${numberWord(weeksLeft)} weeks`} before the playoffs`;
  const tied = standings.filter(r => r.w === standings[SPOTS - 1].w && r.l === standings[SPOTS - 1].l).length;
  const lede = champion ? `<b>${esc(name(champion))}</b> won it all.`
    : regSeasonDone ? `The regular season is over. Six teams are left and one of them is the Showboaters.`
    : `${cap(numberWord(SPOTS))} playoff spots, ${numberWord(weeksLeft)} ${weeksLeft === 1 ? 'week' : 'weeks'} left to earn one. ${clinchedNames.length ? `${clinchedNames.map(esc).join(' and ')} ${clinchedNames.length === 1 ? 'has' : 'have'} clinched.` : 'Nobody has clinched yet.'}${tied >= 3 ? ` ${cap(numberWord(tied))} teams are tied at ${standings[SPOTS - 1].w}-${standings[SPOTS - 1].l} around the cut line.` : ''}`;

  const body = `
${boaters}
${liveNow ? thisSection + recapSection : recapSection + thisSection}
${X.presserSection()}
${X.powerSection()}
${pictureSection}

<section id="teams">
  <h2>Team by <em>team</em></h2>
  <p class="sub">The season so far for all ${N} teams, in standings order, with a scouting report nobody asked for. All-play is a team's record if it had played every other team every week.</p>
  <div class="cards">${teamCards}</div>
</section>

<section id="moves">
  <h2>Roster <em>moves</em></h2>
  <p class="sub">The latest adds and drops.</p>
  <ul class="moves">${u.moves()}</ul>
</section>
${X.hubSection()}`;

  const html = shell({
    base, path: 'keepers/', title: 'Keepers and Sleepers · Showboaters',
    description: `${phase}. Recaps, playoff odds and proudly biased coverage of the Keepers and Sleepers fantasy football league.`,
    ogImage: 'og-keepers.png',
    kicker: `${data.season} season · fantasy football`, h1: 'Keepers and Sleepers', flag: phase, lede, updated: m.updated,
    nav: [
      { href: base || './', label: '← Showboaters home', home: true },
      { href: '#boaters', label: 'Boaters Watch' },
      ...(recapSection ? [{ href: '#recap', label: 'Recap' }] : []),
      ...(thisSection ? [{ href: '#week', label: liveNow ? 'Live' : 'Up next' }] : []),
      { href: '#presser', label: 'Press conference' }, { href: '#power', label: 'Power rankings' },
      { href: '#playoffs', label: regSeasonDone ? 'Bracket' : 'Playoff picture' }, { href: '#teams', label: 'Team by team' }, { href: '#moves', label: 'Moves' },
      { href: 'odds/', label: 'Sportsbook' }, { href: 'matchups/', label: 'Full matchups' }, { href: '#more', label: 'Trophies, grades and more' },
      { href: `${base}degenerates/`, label: 'Downtown Degenerates →', home: true },
    ],
    body, extraCss: X.css,
  });

  const lastHero = lastGames.find(heroIn);
  const playoffGames = heroBracketGames.filter(g => g.status === 'final');
  const summary = {
    name: 'Keepers and Sleepers', href: 'keepers/', phase,
    record: `${m.recStr(HERO)}, ${seedOf(HERO)} seed`,
    status,
    last: lastHero ? (lastHero.winner === HERO
      ? `Beat ${name(lastHero.loser)} ${fmt(Math.max(lastHero.aPts, lastHero.bPts))}–${fmt(Math.min(lastHero.aPts, lastHero.bPts))}`
      : `${name(lastHero.winner)} scored more, pending review`) : null,
    next: nextOpp ? `Week ${nextGame.week} vs ${nextOpp}` : heroChamp ? 'A parade' : heroOut ? 'The 2027 title run' : 'A well-earned bye',
    wins: hero.w + playoffGames.filter(g => g.winner === HERO).length, losses: hero.l + playoffGames.filter(g => g.loser === HERO).length,
    points: hero.pf + playoffGames.reduce((s, g) => s + (isHero(g.aTeam) ? g.aPts : g.bPts), 0),
    ticker: X.ticker(thisGames), tickerWeek: thisWeek, live: liveNow,
  };
  console.log(`keepers: week ${cur}${data.currentWeekComplete ? ' complete' : ''}, ${lastGames.length} recaps, ${thisGames.length} games this week`);
  const forPage = g => ({ id: g.id, week: g.week, aTeam: g.aTeam, bTeam: g.bTeam, aPts: g.aPts, bPts: g.bPts, status: g.status, winner: g.winner,
    label: g.label, aSeed: seedOf(g.aTeam), bSeed: seedOf(g.bTeam), probHtml: X.probRow(g, { honest: true }) + X.oddsBlock(g) });
  const matchupsHtml = buildMatchups(m, {
    league: 'Keepers and Sleepers', leaguePath: 'keepers/', ogImage: 'og-keepers.png', ...extras,
    otherLeague: { name: 'Downtown Degenerates', path: 'degenerates/' },
    sections: [
      { id: 'now', nav: `Week ${thisWeek}`, flag: `Week ${thisWeek} · ${liveNow ? 'live' : 'up next'}`, title: `Week ${thisWeek} <em>${liveNow ? 'live' : 'up next'}</em>`, sub: liveNow ? 'Scores update through game day.' : 'Projections and injury tags update through the week.', games: thisGames.map(forPage) },
      { id: 'last', nav: `Week ${openWeek - 1}`, flag: `Week ${openWeek - 1} · final`, title: `Week ${openWeek - 1} <em>final</em>`, sub: 'The full box scores from last week.', games: lastGames.map(forPage) },
    ],
  });

  // A page to text for every finished game. Games already written up above keep their
  // story; older ones get their own narrator so they don't use up this week's phrases.
  const archive = createNarrator(m, stories, narratorOptions);
  const results = ctx.games.filter(g => g.status === 'final').map(g => ({ g: { ...g, hasBox: g.week >= openWeek - 1 }, ...tell(g, archive), card: g.kind !== 0 || g.week >= openWeek - 2 }));
  return { html, summary, matchupsHtml, pages: X.pages(), results, m, ctx };
}
