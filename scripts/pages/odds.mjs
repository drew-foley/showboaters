// The sportsbook page: this week's board (opening or kickoff line, and the live line), last
// week graded against the closing line, each team's season against the spread, and how the
// book works. The lines themselves come from lib/odds.mjs.
// House rule: the Boaters' numbers are the book's real numbers; the commentary is ours.
import { esc, fmt } from '../lib/core.mjs';

export function oddsPage({ m, ctx, u, subShell, book }) {
  const { data, name, isHero, openWeek } = m;
  const thisGames = ctx.thisGames ?? [], lastGames = ctx.lastGames ?? [];
  const ml = v => (v > 0 ? `+${v}` : `−${-v}`);
  const half = n => (Number.isInteger(n) ? String(n) : n.toFixed(1));

  const card = g => {
    const row = (id, mine, theirs) => u.row({ id, score: g.status === 'upcoming' ? '' : mine, cls: g.status === 'final' ? (g.winner === id ? 'won' : 'lost') : g.status === 'live' && mine > theirs ? 'leading' : '' });
    return `<article class="story-card ${isHero(g.aTeam) || isHero(g.bTeam) ? 'hero-game' : ''}" id="g-${esc(g.id)}">
      <div class="story-head"><span class="tag">${esc(g.label ?? '')}</span><span class="tags">${u.statusChip(g.status)}</span></div>
      ${row(g.aTeam, g.aPts, g.bPts)}${row(g.bTeam, g.bPts, g.aPts)}
      ${book.block(g, { full: true })}
    </article>`;
  };

  // ---------- The season against the closing line ----------
  const stats = new Map(data.teams.map(t => [t.id, { id: t.id, aw: 0, al: 0, ap: 0, over: 0, under: 0, fw: 0, fl: 0, dw: 0, dl: 0, n: 0 }]));
  const upsets = [];
  let rebuilt = 0, graded = 0, favWins = 0, favCovers = 0, overs = 0;
  for (const g of ctx.games.filter(x => x.status === 'final')) {
    const L = book.line(g);
    if (!L) continue;
    graded++;
    if (L.kick.rebuilt) rebuilt++;
    const G = L.grade, pr = L.kp;
    if (G.ou === 'over') overs++;
    if (pr.fav && G.winner === pr.fav) favWins++;
    if (pr.fav && G.ats === pr.fav) favCovers++;
    for (const side of ['a', 'b']) {
      const s = stats.get(side === 'a' ? g.aTeam : g.bTeam);
      if (!s) continue;
      s.n++;
      if (G.ats === 'push') s.ap++; else if (G.ats === side) s.aw++; else s.al++;
      if (G.ou === 'over') s.over++; else if (G.ou === 'under') s.under++;
      if (pr.fav) {
        const won = G.winner === side;
        if (pr.fav === side) { if (won) s.fw++; else s.fl++; } else if (won) s.dw++; else s.dl++;
      }
    }
    const w = G.winner === 'a' ? g.aTeam : g.bTeam, l = G.winner === 'a' ? g.bTeam : g.aTeam;
    if (G.upset && G.winnerMl > 100 && !isHero(l)) upsets.push({ g, w, l, price: G.winnerMl, spread: pr.spread });
  }
  const table = [...stats.values()].filter(s => s.n).sort((a, b) => b.aw / (b.aw + b.al || 1) - a.aw / (a.aw + a.al || 1) || b.aw - a.aw);
  const rows = table.map(s => `<tr class="${isHero(s.id) ? 'me' : ''}"><td><span class="team">${u.logo(s.id)}${esc(name(s.id))}</span></td><td>${s.aw}-${s.al}${s.ap ? '-' + s.ap : ''}</td><td class="num">${(100 * s.aw / (s.aw + s.al || 1)).toFixed(0)}%</td><td>${s.over}-${s.under}</td><td>${s.fw}-${s.fl}</td><td>${s.dw}-${s.dl}</td></tr>`).join('');
  upsets.sort((a, b) => b.price - a.price);
  const upsetRows = upsets.slice(0, 8).map(x => `<tr class="${isHero(x.w) ? 'me' : ''}"><td>${x.g.week}</td><td><span class="team">${u.logo(x.w)}${esc(name(x.w))}</span></td><td>${ml(x.price)}</td><td>${esc(name(x.l))} <span class="st meh">−${half(x.spread)}</span></td><td class="num">${fmt(Math.max(x.g.aPts, x.g.bPts))}–${fmt(Math.min(x.g.aPts, x.g.bPts))}</td></tr>`).join('');

  const live = thisGames.some(g => book.line(g)?.phase === 'live');
  const week = thisGames[0]?.week ?? Math.min(openWeek, m.lastWeek);
  const warn = `<div class="warnbox"><b>Read this before you trust a number.</b> A fantasy line can be moved by the people in the game. Until a player's NFL game kicks off, his manager can swap him out, bench him, or leave an injured player in the lineup on purpose. The book prices the lineup exactly as it is set and has no idea what a manager is planning. So an opening line can be bent by a lineup that is not final, and a live line can jump the moment someone makes a change. The kickoff line is the only one that never moves: it is locked at the week's first NFL kickoff and shows what the book thought before anyone could react to a game. Every lineup change after that is listed under the game it affects.</div>`;

  return subShell('odds', {
    title: 'Sportsbook', h1: 'The sportsbook', flag: thisGames.length ? `Week ${week} · ${live ? 'live lines' : 'lines are open'}` : 'The book is closed',
    lede: 'A point spread, moneyline and total for every game: where the line stood at kickoff, and where it stands right now.',
    description: `${ctx.league} betting lines: spread, moneyline and total for every game, at kickoff and live. For bragging rights only.`,
    sections: [...(thisGames.length ? [['board', live ? 'Live board' : 'The board']] : []), ...(lastGames.length ? [['results', 'Last week']] : []), ...(rows ? [['ats', 'Against the spread']] : []), ['rules', 'House rules']],
    extraCss: `
.warnbox{background:#ff9a4a14;border:1px solid var(--orange);border-left:6px solid var(--orange);border-radius:8px;padding:14px 18px;color:var(--soft);font-size:15px;max-width:92ch;margin-top:26px}
.warnbox b{color:#fff}
.bk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(480px,1fr));gap:16px}
@media(max-width:560px){.bk-grid{grid-template-columns:1fr}}
`,
    body: `
${warn}
${thisGames.length ? `<section id="board">
  <h2>${live ? `Week ${week} <em>live board</em>` : `Week ${week} <em>board</em>`}</h2>
  <p class="sub">${live ? 'The kickoff line on the left is locked. The live line on the right is priced off the score so far and the players still to come.' : 'Lines move with ESPN\'s projections and with every lineup change until the week\'s first NFL kickoff, then lock.'} Favorites are in yellow. Spreads and totals are priced at −110 a side.</p>
  <div class="bk-grid">${thisGames.map(card).join('')}</div>
</section>` : ''}
${lastGames.length ? `<section id="results">
  <h2>Week ${lastGames[0].week} <em>against the line</em></h2>
  <p class="sub">Last week's games, graded against the line as it closed.</p>
  <div class="bk-grid">${lastGames.map(card).join('')}</div>
</section>` : ''}
${rows ? `<section id="ats">
  <h2>The season <em>against the spread</em></h2>
  <p class="sub">${graded} games graded. Favorites won ${favWins} of them outright and covered ${favCovers}; ${overs} went over.</p>
  <div class="tablewrap"><table class="standings" style="min-width:640px">
    <thead><tr><th>Team</th><th>Against the spread</th><th class="num">Cover rate</th><th>Over-under</th><th>As favorite</th><th>As underdog</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
  <p class="fine">As favorite and as underdog are straight-up records. ${rebuilt ? `${rebuilt === graded ? 'These lines were' : `${rebuilt} of these lines were`} rebuilt after the fact from kickoff projections for the lineups that finished the week, because the book only opened in week 16 of 2026. Lines from then on are the ones actually posted.` : ''}</p>
  ${upsetRows ? `<h3><span class="dot" style="--c:var(--orange)"></span>Biggest upsets</h3>
  <p class="sub">The longest prices that came in.</p>
  <div class="tablewrap"><table class="standings" style="min-width:600px">
    <thead><tr><th>Week</th><th>Winner</th><th>Price</th><th>Beat</th><th class="num">Score</th></tr></thead>
    <tbody>${upsetRows}</tbody>
  </table></div>` : ''}
</section>` : ''}
<section id="rules">
  <h2>House <em>rules</em></h2>
  <p class="sub">How the book sets a line, and how to read one.</p>
  <div class="rules">
    <div class="rule" style="--c:var(--flag)"><h4>Three lines</h4><p>The <b>opening line</b> is posted when ESPN opens the week's lineups. It moves until the week's first NFL kickoff, then locks as the <b>kickoff line</b>. From there the <b>live line</b> takes over.</p></div>
    <div class="rule" style="--c:var(--turf2)"><h4>What sets the price</h4><p>Each starter's ESPN projection, adjusted for how projections actually turned out in these two leagues this season, plus how much a lineup's score usually misses by (about 22 points). Live, points already scored count in full and only the players left carry any doubt.</p></div>
    <div class="rule" style="--c:var(--orange)"><h4>Lineup changes</h4><p>Managers can change any starter whose game has not kicked off, so they can move a line. The book does not guess at that. It prices the lineup as set, moves the live line when a change shows up, and lists who went in and out. The kickoff line stays put, and its results are graded on the final score whatever anyone changed afterward.</p></div>
    <div class="rule" style="--c:var(--sky)"><h4>How current it is</h4><p>The site refreshes about every 10 minutes while NFL games are on and about hourly the rest of the week, and can run late. A live line here can be several minutes behind the real score, and behind a lineup change its manager already knows about.</p></div>
    <div class="rule" style="--c:var(--muted)"><h4>The fine print</h4><p>Moneylines include the book's usual cut. A live line comes off the board once a game is all but decided. No bets are taken here. This is for bragging rights only.</p></div>
  </div>
</section>`,
  });
}
