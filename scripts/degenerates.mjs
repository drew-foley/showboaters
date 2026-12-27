// Downtown Degenerates page. This league runs its own playoff format, which ESPN doesn't
// track, so the brackets are worked out here from weekly scores:
//   Weeks 1-11   everyone plays everyone once; seeds by record, then points scored.
//   Weeks 12-14  seeds 1-4 play a double-elimination tournament for playoff seeding;
//                seeds 5-12 play single elimination for the last two playoff spots.
//   Weeks 15-17  six-team bracket, seeds 1 and 2 on a bye in week 15. Fixed bracket, no reseeding.
//                The semifinal losers play each other in week 17 for third place.
import { loadLeague, ui, shell, boatersBlock, titleOdds, boaterFacts, esc, fmt, cap, numberWord, ordinal, LAST_WEEK } from './lib/core.mjs';
import { createNarrator } from './lib/narrative.mjs';
import { buildMatchups } from './matchups.mjs';
import { createExtras } from './extras.mjs';

export function buildDegenerates(root, stories, base, extras) {
  const m = loadLeague(root, 'degenerates', { heroId: 1, regWeeks: 11 });
  const { data, name, pts, isHero, heroId: HERO, openWeek, cur, standings, seedOf, rec, regGames, winnerOf, gamesPlayed, regSeasonDone, starters, bench } = m;
  const u = ui(m, base);

  const games = [
    { id: 'T1', bracket: 'top', week: 12, a: { seed: 1 }, b: { seed: 4 }, win: 'plays for the 1 seed in week 13', lose: 'drops to the week 13 game where the loser becomes the 4 seed' },
    { id: 'T2', bracket: 'top', week: 12, a: { seed: 2 }, b: { seed: 3 }, win: 'plays for the 1 seed in week 13', lose: 'drops to the week 13 game where the loser becomes the 4 seed' },
    { id: 'T3', bracket: 'top', week: 13, title: 'For the 1 seed', a: { w: 'T1', ph: 'Winner of 1 v 4' }, b: { w: 'T2', ph: 'Winner of 2 v 3' }, win: 'takes the 1 seed, a week 14 rest and a week 15 bye', lose: 'plays in week 14 for the 2 seed' },
    { id: 'T4', bracket: 'top', week: 13, title: 'Loser is the 4 seed', a: { l: 'T1', ph: 'Loser of 1 v 4' }, b: { l: 'T2', ph: 'Loser of 2 v 3' }, win: 'plays in week 14 for the 2 seed', lose: 'is locked in as the 4 seed' },
    { id: 'T5', bracket: 'top', week: 14, title: 'For the 2 seed', a: { l: 'T3', ph: 'Loser of the 1-seed game' }, b: { w: 'T4', ph: 'Week 13 survivor' }, win: 'takes the 2 seed and a week 15 bye', lose: 'is the 3 seed' },

    { id: 'P1', bracket: 'playin', week: 12, a: { seed: 5 }, b: { seed: 12 }, win: 'moves on to week 13', lose: 'is eliminated' },
    { id: 'P2', bracket: 'playin', week: 12, a: { seed: 8 }, b: { seed: 9 }, win: 'moves on to week 13', lose: 'is eliminated' },
    { id: 'P3', bracket: 'playin', week: 12, a: { seed: 6 }, b: { seed: 11 }, win: 'moves on to week 13', lose: 'is eliminated' },
    { id: 'P4', bracket: 'playin', week: 12, a: { seed: 7 }, b: { seed: 10 }, win: 'moves on to week 13', lose: 'is eliminated' },
    { id: 'P5', bracket: 'playin', week: 13, title: 'Winner makes the playoffs', a: { w: 'P1', ph: 'Winner of 5 v 12' }, b: { w: 'P2', ph: 'Winner of 8 v 9' }, win: 'clinches a playoff spot', lose: 'is eliminated' },
    { id: 'P6', bracket: 'playin', week: 13, title: 'Winner makes the playoffs', a: { w: 'P3', ph: 'Winner of 6 v 11' }, b: { w: 'P4', ph: 'Winner of 7 v 10' }, win: 'clinches a playoff spot', lose: 'is eliminated' },
    { id: 'P7', bracket: 'playin', week: 14, title: 'For the 5 seed', a: { w: 'P5', ph: 'Week 13 winner' }, b: { w: 'P6', ph: 'Week 13 winner' }, win: 'is the 5 seed', lose: 'is the 6 seed' },

    { id: 'F1', bracket: 'final', week: 15, title: 'Quarterfinal', a: { l: 'T4', ps: 4, ph: '4 seed' }, b: { w: 'P7', ps: 5, ph: '5 seed' }, win: 'faces the 1 seed in the semifinals', lose: 'is eliminated' },
    { id: 'F2', bracket: 'final', week: 15, title: 'Quarterfinal', a: { l: 'T5', ps: 3, ph: '3 seed' }, b: { l: 'P7', ps: 6, ph: '6 seed' }, win: 'faces the 2 seed in the semifinals', lose: 'is eliminated' },
    { id: 'F3', bracket: 'final', week: 16, title: 'Semifinal', a: { w: 'T3', ps: 1, ph: '1 seed' }, b: { w: 'F1', ph: 'Winner of 4 v 5' }, win: 'plays for the championship', lose: 'plays for third place' },
    { id: 'F4', bracket: 'final', week: 16, title: 'Semifinal', a: { w: 'T5', ps: 2, ph: '2 seed' }, b: { w: 'F2', ph: 'Winner of 3 v 6' }, win: 'plays for the championship', lose: 'plays for third place' },
    { id: 'F5', bracket: 'final', week: 17, title: 'Championship', a: { w: 'F3', ph: 'Semifinal winner' }, b: { w: 'F4', ph: 'Semifinal winner' }, win: 'is the league champion', lose: 'finishes second' },
    { id: 'F6', bracket: 'final', week: 17, title: 'Third place', a: { l: 'F3', ph: 'Semifinal loser' }, b: { l: 'F4', ph: 'Semifinal loser' }, win: 'finishes third', lose: 'finishes fourth' },
  ];
  const byId = new Map(games.map(g => [g.id, g]));
  const playoffSeed = new Map(); // teamId -> seed in the final six-team bracket
  const eliminated = new Map(); // teamId -> week knocked out of the title race
  const place = new Map(); // teamId -> final finishing place, for the top four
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
      if (g.lose === 'is eliminated' || g.id === 'F3' || g.id === 'F4') eliminated.set(g.loser, g.week);
      if (g.id === 'T3') playoffSeed.set(g.winner, 1);
      if (g.id === 'T4') playoffSeed.set(g.loser, 4);
      if (g.id === 'T5') { playoffSeed.set(g.winner, 2); playoffSeed.set(g.loser, 3); }
      if (g.id === 'P7') { playoffSeed.set(g.winner, 5); playoffSeed.set(g.loser, 6); }
      if (g.id === 'F5') { champion = g.winner; place.set(g.winner, 1); place.set(g.loser, 2); }
      if (g.id === 'F6') { place.set(g.winner, 3); place.set(g.loser, 4); }
    }
  }
  const clinched = new Set();
  for (const s of standings.slice(0, 4)) if (regSeasonDone) clinched.add(s.id);
  for (const id of ['P5', 'P6']) if (byId.get(id).winner) clinched.add(byId.get(id).winner);

  function teamStatus(id) {
    if (!regSeasonDone) return { cls: '', text: 'Regular season' };
    if (champion === id) return { cls: 'good', text: 'Champion' };
    const pl = place.get(id), f6 = byId.get('F6');
    if (pl) return isHero(id) ? { cls: 'good', text: pl === 3 ? 'Third place, first in merit' : 'Robbed' } : { cls: pl <= 3 ? 'good' : 'meh', text: ['', '', 'Runner-up', 'Finished third', 'Finished fourth'][pl] };
    if (f6.ready && (f6.aTeam === id || f6.bTeam === id)) return { cls: 'warn', text: 'Playing for third place' };
    if (eliminated.has(id)) return isHero(id) ? { cls: 'good', text: `Robbed in week ${eliminated.get(id)}` } : { cls: 'out', text: `Eliminated in week ${eliminated.get(id)}` };
    if (playoffSeed.has(id)) return { cls: 'good', text: `Playoff ${playoffSeed.get(id)} seed` };
    if (clinched.has(id)) return { cls: 'good', text: seedOf(id) <= 4 ? 'In the playoffs, playing for seeding' : 'Clinched a playoff spot' };
    return { cls: 'warn', text: 'Alive in the play-in' };
  }

  // In the final bracket, quote the seeds earned in weeks 12-14 rather than regular-season seeds.
  const narratorOptions = { seedFor: (g, id) => (g.bracket === 'final' ? playoffSeed.get(id) : null) ?? seedOf(id) };
  const narrator = createNarrator(m, stories, narratorOptions);
  // Each game is written up once, so every page that shows it tells the same story.
  const told = new Map();
  const tell = (g, by = narrator) => { if (!told.has(g.id)) told.set(g.id, { headline: by.headline(g), text: by.story(g), tags: by.tags(g) }); return told.get(g.id); };

  // ---------- Cards ----------
  const displaySeed = (g, id, slot) => slot.ps ?? (g.bracket === 'final' ? (playoffSeed.get(id) ?? seedOf(id)) : seedOf(id));
  function gameRow(g, side) {
    const id = side === 'a' ? g.aTeam : g.bTeam, slot = g[side];
    if (id == null) return u.row({ id: null, seed: slot.ps ?? '', placeholder: slot.ph });
    const score = side === 'a' ? g.aPts : g.bPts, other = side === 'a' ? g.bPts : g.aPts;
    const cls = g.status === 'final' ? (g.winner === id ? 'won' : 'lost') : g.status === 'live' && score > other ? 'leading' : '';
    return u.row({ id, seed: displaySeed(g, id, slot), score: g.status === 'upcoming' ? '' : score, cls });
  }
  const heroIn = g => g.ready && (isHero(g.aTeam) || isHero(g.bTeam));
  const G = id => { const g = byId.get(id); return u.gameCard({ title: g.title, status: g.status, rows: gameRow(g, 'a') + gameRow(g, 'b'), note: g.tie ? 'Tied, so the higher seed advances' : '', hero: heroIn(g) }); };
  const slotRow = (id, seed, placeholder) => u.row({ id, seed, placeholder });
  const flag = w => (w === openWeek && openWeek <= LAST_WEEK ? (cur === openWeek ? 'now' : 'next') : '');
  const oneSeed = byId.get('T3').winner ?? null, twoSeed = byId.get('T5').winner ?? null;
  const topLosers = ['T1', 'T2'].map(id => byId.get(id).loser).filter(x => x != null);

  const topBracket = u.tree([
    { title: 'Week 12', flag: flag(12), slots: [G('T1'), G('T2')] },
    { title: 'Week 13 · winners', flag: flag(13), solo: true, slots: [G('T3')] },
    { title: 'Week 14', flag: flag(14), slots: [u.infoCard('1 seed', 'Rests', slotRow(oneSeed, 1, 'Winner of the 1-seed game'), 'prize')] },
  ]) + `<div class="tree-label">Second chance</div>` + u.tree([
    { title: 'Week 12 losers', solo: true, slots: [u.infoCard('Dropped down', '', topLosers.length === 2 ? topLosers.map(id => slotRow(id, seedOf(id))).join('') : slotRow(null, '', 'Loser of 1 v 4') + slotRow(null, '', 'Loser of 2 v 3'), 'drop')] },
    { title: 'Week 13 · losers', flag: flag(13), solo: true, slots: [G('T4')] },
    { title: 'Week 14', flag: flag(14), slots: [G('T5')] },
  ]);
  const playinBracket = u.tree([
    { title: 'Week 12', flag: flag(12), slots: [G('P1'), G('P2'), G('P3'), G('P4')] },
    { title: 'Week 13', flag: flag(13), slots: [G('P5'), G('P6')] },
    { title: 'Week 14', flag: flag(14), slots: [G('P7')] },
  ]);
  const finalBracket = u.tree([
    { title: 'Week 15 · quarterfinals', flag: flag(15), slots: [
      u.infoCard('1 seed', 'Bye', slotRow(oneSeed, 1, 'Top-4 winner'), 'prize'), G('F1'), G('F2'),
      u.infoCard('2 seed', 'Bye', slotRow(twoSeed, 2, 'Top-4 runner-up'), 'prize')] },
    { title: 'Week 16 · semifinals', flag: flag(16), slots: [G('F3'), G('F4')] },
    { title: 'Week 17 · championship', flag: flag(17), solo: true, slots: [G('F5')] },
    { title: 'Champion', slots: [u.infoCard('League champion', '', slotRow(champion, '', 'To be decided'), 'prize')] },
  ]);

  // Third place: the two semifinal losers meet in week 17.
  const third = byId.get('F6');
  const thirdTree = `<div class="tree-label">Third place</div><div class="third">${u.tree([
    { title: 'Week 16 losers', solo: true, slots: [u.infoCard('Semifinal losers', '', slotRow(third.aTeam, '', 'Semifinal loser') + slotRow(third.bTeam, '', 'Semifinal loser'), 'drop')] },
    { title: 'Week 17 · third place', flag: flag(17), slots: [G('F6')] },
  ])}</div>`;

  const LABEL = { top: 'Seeding tournament', playin: 'Play-in', final: 'Playoffs' };
  const labelOf = g => LABEL[g.bracket] + (g.title ? ' · ' + g.title : '');

  // Every game of the season in one list, for the extra pages: the round robin, then the brackets.
  const regList = regGames.map(g => {
    const [w, l] = winnerOf(g);
    return { id: `w${g.week}-${Math.min(g.home, g.away)}-${Math.max(g.home, g.away)}`, week: g.week, aTeam: g.home, bTeam: g.away, aPts: g.hp, bPts: g.ap, status: 'final', winner: w, loser: l, label: 'Regular season', kind: 0 };
  });
  for (const g of games) { g.label = labelOf(g); g.kind = g.bracket === 'final' ? 1 : 3; }
  const heroFinish = (id, label, i) => (isHero(id) && i > 0 ? (i === 2 ? 'Third place, first in merit' : 'Robbed') : label);
  const finalOrder = champion == null ? null : (() => {
    const top = [1, 2, 3, 4].map(n => [...place].find(([, p]) => p === n)?.[0]).filter(x => x != null)
      .map((id, i) => ({ id, label: heroFinish(id, ['Champion', 'Runner-up', 'Won the third-place game', 'Lost the third-place game'][i], i) }));
    const qf = ['F1', 'F2'].map(id => byId.get(id).loser).filter(x => x != null).sort((a, b) => playoffSeed.get(a) - playoffSeed.get(b))
      .map(id => ({ id, label: heroFinish(id, 'Lost in the quarterfinals', 5) }));
    const placed = new Set([...top, ...qf].map(x => x.id));
    const rest = standings.filter(r => !placed.has(r.id)).sort((a, b) => (eliminated.get(b.id) ?? 0) - (eliminated.get(a.id) ?? 0) || a.seed - b.seed)
      .map(r => ({ id: r.id, label: heroFinish(r.id, `Out in the play-in, week ${eliminated.get(r.id)}`, 5) }));
    return [...top, ...qf, ...rest];
  })();
  const ctx = {
    league: 'Downtown Degenerates', leaguePath: 'degenerates/', ogImage: 'og-degenerates.png', stories, nfl: extras.nfl, history: extras.history?.degenerates, lines: extras.lines?.degenerates,
    games: [...regList, ...games.filter(g => g.ready)], champion, place, finalOrder, heroOut: eliminated.has(HERO),
    scenario: {
      tags: [[4, 'Seeding tournament', 'good'], [12, 'Play-in', 'warn']], cuts: [5], pairsTitle: 'Week 12 pairings',
      pairs: [['Seeding tournament', 1, 4], ['Seeding tournament', 2, 3], ['Play-in', 5, 12], ['Play-in', 8, 9], ['Play-in', 6, 11], ['Play-in', 7, 10]],
      note: 'The top four go to the seeding tournament and are already in the playoffs. Seeds 5 to 12 play in for the last two spots.',
    },
  };
  const X = createExtras(m, ctx);

  const story = g => { const t = tell(g); return u.storyCard({
    label: g.label, labelCls: `tag-${g.bracket}`, tags: t.tags, status: g.status,
    rows: gameRow(g, 'a') + gameRow(g, 'b'), extra: X.probRow(g) + X.oddsBlock(g), headline: t.headline, text: t.text, week: g.week, a: g.aTeam, b: g.bTeam, hero: heroIn(g), more: `matchups/#g-${g.id}`,
    share: g.status === 'final' ? `results/${g.id}/` : '',
  }); };
  const thisWeek = Math.min(openWeek, LAST_WEEK);
  const thisGames = regSeasonDone && openWeek <= LAST_WEEK ? games.filter(g => g.week === thisWeek && g.ready) : [];
  const lastGames = games.filter(g => g.week === openWeek - 1 && g.status === 'final');
  const liveNow = thisGames.some(g => g.status === 'live');
  ctx.thisGames = thisGames; ctx.lastGames = lastGames;
  const inThis = new Set(thisGames.flatMap(g => [g.aTeam, g.bTeam]));
  const resting = thisGames.length ? data.teams.filter(t => !inThis.has(t.id) && !eliminated.has(t.id)) : [];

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
  <p class="sub">${liveNow ? 'Scores can still change until the week goes final.' : 'What is at stake, and who should be nervous.'}</p>
  ${previewLead && !liveNow ? `<p class="lead">${previewLead}</p>` : ''}
  <div class="grid">${thisGames.map(story).join('')}</div>
  ${resting.length ? `<p class="idle">Not playing in week ${thisWeek}: ${resting.map(t => `<b>${esc(t.name)}</b>`).join(', ')}.</p>` : ''}
</section>` : '';

  // ---------- Boaters Watch ----------
  const hero = rec.get(HERO);
  const heroGames = games.filter(heroIn);
  const heroOut = eliminated.has(HERO), heroChamp = champion === HERO, heroClinched = clinched.has(HERO);
  const playoffWins = heroGames.filter(g => g.winner === HERO).length;
  const playoffLosses = heroGames.filter(g => g.loser === HERO).length;
  const outscored = [...rec.values()].filter(r => r.id !== HERO && r.pf < hero.pf).length;
  const closeLosses = regGames.filter(g => winnerOf(g)[1] === HERO).map(g => { const [, , a, b] = winnerOf(g); return a - b; }).filter(x => x < 5);
  const heroScores = Array.from({ length: Math.min(openWeek - 1, LAST_WEEK) }, (_, i) => ({ week: i + 1, pts: pts(i + 1, HERO) }));
  const heroLatest = heroScores.at(-1);
  const heroHigh = [...heroScores].sort((a, b) => b.pts - a.pts)[0];
  const heroBench = heroLatest ? bench(heroLatest.week, HERO).filter(p => p.proj >= 10).sort((a, b) => b.proj - a.proj).slice(0, 2).map(p => p.name) : [];

  const tiles = [];
  if (heroLatest) tiles.push([fmt(heroLatest.pts), heroLatest.week === heroHigh.week ? `points in week ${heroLatest.week}, their best of the season. They are peaking on schedule.` : `points in week ${heroLatest.week}. The season high of ${fmt(heroHigh.pts)} remains available on request.`]);
  const totals = data.teams.map(t => ({ id: t.id, total: heroScores.reduce((s, x) => s + pts(x.week, t.id), 0) })).sort((a, b) => b.total - a.total);
  const totalRank = totals.findIndex(t => t.id === HERO) + 1;
  if (heroScores.length > gamesPlayed && totalRank <= 3) tiles.push([ordinal(totalRank), `in total points across the whole league this season${totalRank > 1 ? `, ${fmt(totals[0].total - totals[totalRank - 1].total)} behind first` : ''}. ${heroOut ? 'The bracket has been referred to the competition committee.' : 'The numbers have always known.'}`]);
  if (gamesPlayed) tiles.push([fmt(hero.pf), `regular-season points, more than ${outscored} of the other ${data.teams.length - 1} teams.`]);
  if (closeLosses.length >= 2) tiles.push([fmt(closeLosses.reduce((s, x) => s + x, 0)), `total points decided ${closeLosses.length} of their losses. The Boaters were a rounding error from ${hero.w + closeLosses.length}-${hero.l - closeLosses.length}.`]);
  if (gamesPlayed && hero.allPct >= 0.6) tiles.push([`${Math.round(hero.allPct * 100)}%`, `of all possible matchups won this season (${hero.allW}-${hero.allL} against the whole league, every week).`]);
  if (heroBench.length) tiles.push([`${heroBench.length} deep`, `${heroBench.join(' and ')} sat on the bench last week. Other teams call that a starting lineup.`]);

  const stages = seedOf(HERO) >= 5
    ? [[12, 'Win the play-in opener'], [13, 'Clinch a playoff spot'], [14, 'Play for the 5 seed'], [15, 'Quarterfinal'], [16, 'Semifinal'], [17, 'Lift the trophy']]
    : [[12, 'Seeding tournament'], [13, 'Seeding tournament'], [14, 'Seeding tournament'], [15, 'Quarterfinal or a bye'], [16, 'Semifinal'], [17, 'Lift the trophy']];
  const path = stages.map(([week, label]) => {
    const g = heroGames.find(x => x.week === week);
    const opp = g ? (isHero(g.aTeam) ? g.bTeam : g.aTeam) : null;
    let state = 'future', detail = '';
    if (g?.status === 'final') {
      const [hp, op] = isHero(g.aTeam) ? [g.aPts, g.bPts] : [g.bPts, g.aPts];
      state = g.winner === HERO ? 'done' : 'robbed';
      detail = g.winner === HERO ? `Beat ${name(opp)} ${fmt(hp)}–${fmt(op)}` : `${name(opp)} scored more, somehow`;
    } else if (g) { state = week === openWeek ? 'next' : 'future'; detail = `vs ${name(opp)}`; }
    else if (heroOut && week > eliminated.get(HERO)) detail = 'Rescheduled for 2027';
    else if (week === openWeek) state = 'next';
    return { week, label, detail, state };
  });
  const mustWins = stages.filter(([week, label]) => week >= openWeek && !/5 seed|Seeding|bye/.test(label)).length;
  const nextHeroGame = heroGames.find(g => g.status !== 'final');
  const nextOpp = nextHeroGame ? name(isHero(nextHeroGame.aTeam) ? nextHeroGame.bTeam : nextHeroGame.aTeam) : null;
  const winsLine = `${cap(numberWord(mustWins))} ${mustWins === 1 ? 'win' : 'wins'}`;
  const [headline, blurb] = heroChamp ? ['Champions. As foretold.', 'The Boaters have completed the formality of winning the league. The trophy has been informed and is thrilled.']
    : heroOut ? ['The Boaters were robbed.', 'The play is under review. The Boaters remain the best team in the league on merit, on film and on this website, and the 2027 title run has already begun.']
    : heroClinched ? ['The Boaters are in. Hide your trophies.', `Playoff spot secured. ${winsLine} to go, and the league finally gets the champion it deserves.`]
    : !regSeasonDone ? ['The Boaters are coming.', 'The regular season is a formality the Boaters are politely observing.']
    : ['The Boaters are coming.', `${winsLine} from the trophy${nextOpp ? `, starting with ${nextOpp}` : ''}. Every team still alive has been notified. Several have asked whether it's too late to forfeit with dignity.`];
  const contenders = standings.filter(r => !eliminated.has(r.id)).map(r => r.id);
  const status = teamStatus(HERO).text;

  const boaters = boatersBlock({
    base, kicker: "Boaters Watch · the people's champion", headline, blurb,
    chips: [[m.recStr(HERO), 'regular season'], ...(playoffWins + playoffLosses ? [[`${playoffWins}-${playoffLosses}`, 'since week 12']] : []), [status, '']],
    tiles, path,
    odds: heroOut ? titleOdds(standings.map(r => r.id), HERO, name).slice(0, 8) : champion && !heroChamp ? [] : titleOdds(contenders, HERO, name, { heroChamp }),
    oddsTitle: heroOut ? '2027 title odds' : 'Title odds',
    oddsNote: heroOut ? "As calculated by the Boaters' front office, which has already moved on to next season." : "As calculated by the Boaters' front office, using a proprietary method called wanting it more.",
    facts: boaterFacts(openWeek),
  });

  // ---------- Season numbers ----------
  const notHeroLoss = g => !isHero(winnerOf(g)[1]);
  const allScores = [];
  for (let w = 1; w <= Math.min(openWeek - 1, LAST_WEEK); w++) for (const t of data.teams) allScores.push({ week: w, id: t.id, pts: pts(w, t.id) });
  const seasonHigh = [...allScores].sort((a, b) => b.pts - a.pts)[0];
  const lo = allScores.filter(x => !isHero(x.id) && x.week <= gamesPlayed).sort((a, b) => a.pts - b.pts)[0];
  const blowout = regGames.filter(notHeroLoss).sort((a, b) => Math.abs(b.hp - b.ap) - Math.abs(a.hp - a.ap))[0];
  const nailbiter = regGames.filter(notHeroLoss).sort((a, b) => Math.abs(a.hp - a.ap) - Math.abs(b.hp - b.ap))[0];
  const lucky = [...rec.values()].filter(r => !isHero(r.id)).sort((a, b) => b.luck - a.luck)[0];
  const unlucky = [...rec.values()].sort((a, b) => a.luck - b.luck)[0];
  const playerGames = [];
  for (let w = 1; w <= Math.min(openWeek, LAST_WEEK); w++) for (const t of data.teams) for (const p of starters(w, t.id)) playerGames.push({ ...p, week: w, teamId: t.id });
  const bestPlayer = playerGames.sort((a, b) => b.pts - a.pts)[0];
  const facts = [];
  if (seasonHigh) facts.push(['Highest score', fmt(seasonHigh.pts), `${name(seasonHigh.id)}, week ${seasonHigh.week}`]);
  if (lo) facts.push(['Lowest score', fmt(lo.pts), `${name(lo.id)}, week ${lo.week}`]);
  if (blowout) { const [w, l, a, b] = winnerOf(blowout); facts.push(['Biggest blowout', `${fmt(a - b)} pts`, `${name(w)} over ${name(l)}, week ${blowout.week}`]); }
  if (nailbiter) { const [w, l, a, b] = winnerOf(nailbiter); facts.push(['Closest game', `${fmt(a - b)} pts`, `${name(w)} over ${name(l)}, week ${nailbiter.week}`]); }
  if (bestPlayer) facts.push(['Best single game', fmt(bestPlayer.pts), `${bestPlayer.name} for ${name(bestPlayer.teamId)}, week ${bestPlayer.week}`]);
  if (lucky && gamesPlayed) facts.push(['Luckiest team', `+${fmt(lucky.luck)} wins`, `${name(lucky.id)} won more than their scoring deserved`]);
  if (unlucky && gamesPlayed) facts.push(['Unluckiest team', `${fmt(unlucky.luck)} wins`, `${name(unlucky.id)} scored better than their record shows`]);

  // ---------- Page ----------
  const phase = !regSeasonDone ? `Week ${cur} of the regular season`
    : champion ? `${name(champion)} are the ${data.season} champions`
    : thisWeek <= 14 ? `Week ${thisWeek} · seeding tournament and play-in · round ${thisWeek - 11} of 3`
    : thisWeek === 15 ? 'Week 15 · playoff quarterfinals' : thisWeek === 16 ? 'Week 16 · playoff semifinals' : 'Week 17 · championship and third-place game';
  const outList = [...eliminated.keys()].filter(id => !isHero(id));
  const lede = !regSeasonDone ? ''
    : champion ? `<b>${esc(name(champion))}</b> won it all.`
    : `${data.teams.length - eliminated.size} of ${data.teams.length} teams are still alive. ${outList.length ? `Out so far: ${outList.map(id => esc(name(id))).join(', ')}.` : 'Nobody has been eliminated yet.'}`;

  const body = `
${boaters}
${liveNow ? thisSection + recapSection : recapSection + thisSection}
${X.presserSection()}
${X.powerSection()}

<section id="brackets">
  <h2>The <em>brackets</em></h2>
  <p class="sub">Numbers beside each team are seeds. Weeks 12–14 use regular-season seeds; the playoff bracket uses the seeds earned in those three weeks.</p>
  <h3 style="--c:var(--flag)"><span class="dot"></span>Seeding tournament · top 4</h3>
  <p class="sub">All four are already in the playoffs. Win twice and you are the 1 seed. Lose once and you get a second chance below.</p>
  ${topBracket}
  <h3 style="--c:var(--sky)"><span class="dot"></span>Play-in · seeds 5–12</h3>
  <p class="sub">Single elimination for the last two playoff spots. Win twice and you are in; the week 14 game only decides who is the 5 seed and who is the 6.</p>
  ${playinBracket}
  <h3 style="--c:var(--orange)"><span class="dot"></span>The playoffs · weeks 15–17</h3>
  <p class="sub">Six teams, fixed bracket, no reseeding. The semifinal losers play for third place in week 17.</p>
  ${finalBracket}
  ${thirdTree}
</section>

<section id="format">
  <h2>How it <em>works</em></h2>
  <p class="sub">The league plays a format ESPN doesn't track, so this site keeps the brackets.</p>
  <div class="rules">
    <div class="rule" style="--c:var(--muted)"><h4>Weeks 1–11</h4><p>Everyone plays everyone exactly once. Seeds are set by record, with total points scored as the tiebreaker.</p></div>
    <div class="rule" style="--c:var(--flag)"><h4>Weeks 12–14 · top 4</h4><p>A double-elimination tournament for seeding. Win twice and you are the 1 seed. The week 14 winner is the 2 seed and the loser is the 3 seed. Lose twice by week 13 and you are the 4 seed.</p></div>
    <div class="rule" style="--c:var(--sky)"><h4>Weeks 12–14 · bottom 8</h4><p>Single elimination. The two teams left after week 13 take the last playoff spots, then play in week 14 for the 5 seed.</p></div>
    <div class="rule" style="--c:var(--orange)"><h4>Weeks 15–17</h4><p>Week 15: 4 v 5 and 3 v 6, with the 1 and 2 seeds on a bye. Week 16: the 1 seed plays the 4 v 5 winner and the 2 seed plays the 3 v 6 winner. Week 17: the championship, plus a third-place game between the two semifinal losers.</p></div>
  </div>
</section>

<section id="standings">
  <h2>Regular season <em>standings</em></h2>
  <p class="sub">${regSeasonDone ? 'Final after week 11. The yellow line is the cut between the seeding tournament and the play-in.' : `Through week ${gamesPlayed}.`}</p>
  <div class="tablewrap"><table class="standings">
    <thead><tr><th>Seed</th><th>Team</th><th>Record</th><th class="num">Points for</th><th class="num">Points against</th><th>All-play</th><th>Now</th></tr></thead>
    <tbody>${standings.map(r => { const s = teamStatus(r.id); return `<tr class="${r.seed === 5 ? 'cut' : ''} ${isHero(r.id) ? 'me' : ''}"><td>${r.seed}</td><td><span class="team">${u.logo(r.id)}${esc(name(r.id))}</span></td><td>${m.recStr(r.id)}</td><td class="num">${fmt(r.pf)}</td><td class="num">${fmt(r.pa)}</td><td>${r.allW}-${r.allL}</td><td><span class="st ${s.cls}">${esc(s.text)}</span></td></tr>`; }).join('')}</tbody>
  </table></div>
  <p class="sub" style="margin-top:10px">All-play is each team's record if it had played every other team every week, which strips out schedule luck.</p>
</section>

<section id="numbers">
  <h2>Season <em>numbers</em></h2>
  <p class="sub">Luck, blowouts and close games are from the regular season. High score and best single game include weeks 12 and later.</p>
  <div class="facts">${facts.map(([k, v, d]) => `<div class="fact"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="d">${esc(d)}</div></div>`).join('')}</div>
</section>

<section id="moves">
  <h2>Roster <em>moves</em></h2>
  <p class="sub">The latest adds and drops.</p>
  <ul class="moves">${u.moves()}</ul>
</section>
${X.hubSection()}`;

  const html = shell({
    base, path: 'degenerates/', title: 'Downtown Degenerates · Showboaters',
    description: `${phase}. Brackets, recaps and proudly biased coverage of the Downtown Degenerates fantasy football league.`,
    ogImage: 'og-degenerates.png',
    kicker: `${data.season} season · fantasy football`, h1: 'Downtown Degenerates', flag: phase, lede, updated: m.updated,
    nav: [
      { href: base || './', label: '← Showboaters home', home: true },
      { href: '#boaters', label: 'Boaters Watch' },
      ...(recapSection ? [{ href: '#recap', label: 'Recap' }] : []),
      ...(thisSection ? [{ href: '#week', label: liveNow ? 'Live' : 'Up next' }] : []),
      { href: '#presser', label: 'Press conference' }, { href: '#power', label: 'Power rankings' },
      { href: '#brackets', label: 'Brackets' }, { href: '#standings', label: 'Standings' }, { href: '#numbers', label: 'Numbers' }, { href: '#moves', label: 'Moves' },
      { href: 'odds/', label: 'Sportsbook' }, { href: 'matchups/', label: 'Full matchups' }, { href: '#more', label: 'Trophies, grades and more' },
      { href: `${base}keepers/`, label: 'Keepers and Sleepers →', home: true },
    ],
    body, extraCss: X.css,
  });

  const lastHero = lastGames.find(heroIn);
  const summary = {
    name: 'Downtown Degenerates', href: 'degenerates/', phase,
    record: `${m.recStr(HERO)}${playoffWins + playoffLosses ? `, then ${playoffWins}-${playoffLosses} since week 12` : ''}`,
    status,
    last: lastHero ? (lastHero.winner === HERO
      ? `Beat ${name(lastHero.loser)} ${fmt(Math.max(lastHero.aPts, lastHero.bPts))}–${fmt(Math.min(lastHero.aPts, lastHero.bPts))}`
      : `${name(lastHero.winner)} scored more, pending review`) : null,
    next: nextOpp ? `Week ${nextHeroGame.week} vs ${nextOpp}${nextHeroGame.title ? ` (${nextHeroGame.title.toLowerCase()})` : ''}` : heroChamp ? 'A parade' : 'The 2027 title run',
    wins: hero.w + playoffWins, losses: hero.l + playoffLosses, points: heroScores.reduce((s, x) => s + x.pts, 0),
    ticker: X.ticker(thisGames), tickerWeek: thisWeek, live: liveNow,
  };
  console.log(`degenerates: week ${cur}${data.currentWeekComplete ? ' complete' : ''}, ${eliminated.size} eliminated, ${lastGames.length} recaps, ${thisGames.length} games this week`);
  const forPage = g => ({ id: g.id, week: g.week, aTeam: g.aTeam, bTeam: g.bTeam, aPts: g.aPts, bPts: g.bPts, status: g.status, winner: g.winner,
    label: g.label, aSeed: displaySeed(g, g.aTeam, g.a), bSeed: displaySeed(g, g.bTeam, g.b), probHtml: X.probRow(g, { honest: true }) + X.oddsBlock(g) });
  const matchupsHtml = buildMatchups(m, {
    league: 'Downtown Degenerates', leaguePath: 'degenerates/', ogImage: 'og-degenerates.png', ...extras,
    otherLeague: { name: 'Keepers and Sleepers', path: 'keepers/' },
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
