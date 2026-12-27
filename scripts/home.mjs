// Home page: the front door to both leagues.
import { shell, boaterFacts, esc, fmt } from './lib/core.mjs';

export function buildHome(leagues, base, { guests = [] } = {}) {
  const wins = leagues.reduce((s, l) => s + l.wins, 0), losses = leagues.reduce((s, l) => s + l.losses, 0);
  const points = leagues.reduce((s, l) => s + l.points, 0);
  const tiles = [
    [`${wins}-${losses}`, 'combined record across both leagues this season. The losses are under review.'],
    [fmt(points), 'total points scored, each one a small gift to the sport.'],
    ['0', "losses that were the Boaters' fault, according to an internal investigation by the Boaters."],
    [String(leagues.length), 'leagues currently being graced by their presence.'],
  ];
  const card = l => `<a class="league" href="${base}${l.href}">
    <span class="where">${esc(l.phase)}</span>
    <h3>${esc(l.name)}</h3>
    <dl>
      <dt>Boaters</dt><dd><b>${esc(l.record)}</b></dd>
      <dt>Status</dt><dd>${esc(l.status)}</dd>
      ${l.last ? `<dt>Last week</dt><dd>${esc(l.last)}</dd>` : ''}
      <dt>Next</dt><dd>${esc(l.next)}</dd>
    </dl>
    <span class="btn"><span>Enter the league →</span></span>
  </a>`;

  // This week's games in both leagues, as of the last update.
  const pct = p => (p >= 0.995 ? '99%' : p <= 0.005 ? '1%' : `${Math.round(p * 100)}%`);
  const game = (l, g) => {
    const played = g.status !== 'upcoming';
    const lead = played && g.aPts !== g.bPts ? (g.aPts > g.bPts ? 'a' : 'b') : '';
    const side = (nm, pts, hero, won) => `<span class="sb-t ${hero ? 'me' : ''} ${won ? 'up' : ''}"><span>${esc(nm)}</span><b>${played ? fmt(pts) : ''}</b></span>`;
    // The Boaters' chances are quoted the way the Boaters would quote them.
    const hero = g.heroA || g.heroB;
    const odds = g.aProb == null ? '' : hero ? 'Boaters to win: 99.2%, by our count' : (fav => (g.line && g.line.startsWith(fav) ? `${esc(g.line)} · ${pct(Math.max(g.aProb, 1 - g.aProb))} to win` : `${g.line ? `${esc(g.line)} · ` : ''}${esc(fav)} ${pct(Math.max(g.aProb, 1 - g.aProb))} to win`))(g.aProb >= 0.5 ? g.a : g.b);
    return `<a class="sb-g ${hero ? 'hero' : ''}" href="${base}${g.href}">
      <span class="sb-h"><span>${esc(g.label)}</span>${g.status === 'live' ? '<span class="chip chip-live">Live</span>' : g.status === 'final' ? '<span class="chip chip-final">Final</span>' : '<span class="chip">Up next</span>'}</span>
      ${side(g.a, g.aPts, g.heroA, lead === 'a')}${side(g.b, g.bPts, g.heroB, lead === 'b')}
      ${odds ? `<span class="sb-o">${odds}</span>` : ''}
    </a>`;
  };
  const boards = leagues.filter(l => l.ticker?.length);
  const scoreboard = boards.length ? `<section id="scores">
  <h2>${boards.some(l => l.live) ? 'Live <em>now</em>' : 'This week\'s <em>games</em>'}</h2>
  <p class="sub">Both leagues at a glance. Tap a game for every player.</p>
  ${boards.map(l => `<h4 class="sb-l">${esc(l.name)} · week ${l.tickerWeek}</h4><div class="sb">${l.ticker.map(g => game(l, g)).join('')}</div>`).join('')}
</section>` : '';
  const css = `
.sb{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;margin-bottom:18px}
.sb-l{margin:18px 0 8px}
.sb-g{display:block;background:var(--panel);border:1px solid var(--line);border-radius:8px;text-decoration:none;overflow:hidden;transition:border-color .15s}
.sb-g:hover{border-color:var(--flag)}
.sb-g.hero{border-color:var(--boat);box-shadow:0 0 0 1px var(--boat)}
.sb-h{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 12px;background:var(--panel2);font:700 12px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.sb-t{display:flex;justify-content:space-between;gap:10px;padding:8px 12px;border-top:1px solid var(--line);font-weight:600;color:var(--soft)}
.sb-t span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sb-t b{font:400 18px Anton,sans-serif;font-variant-numeric:tabular-nums}
.sb-t.up{color:#fff}.sb-t.up b{color:var(--flag)}
.sb-t.me span{color:var(--boat2);font-weight:800}
.sb-o{display:block;padding:6px 12px;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}
`;

  const body = `
<div class="welcome">
  <div class="crest-wrap"><img class="crest" src="${base}assets/showboaters.jpg" alt="Showboaters logo" width="604" height="536"></div>
  <div>
    <p>Welcome, friends, rivals, and anyone who was texted this link against their will.</p>
    <p>This is the official home of the Showboaters, the most decorated franchise in fantasy football by our own count. We cover two leagues here with total accuracy about the scores and total devotion to one team.</p>
    <p>Pick a league. Read the recaps. Check the playoff odds. Try not to take it personally.</p>
  </div>
</div>

${scoreboard}

<section id="leagues">
  <h2>Pick a <em>league</em></h2>
  <p class="sub">Both update on their own through game day.</p>
  <div class="leagues">${leagues.map(card).join('')}</div>
</section>

<section id="franchise">
  <h2>The franchise, <em>by the numbers</em></h2>
  <p class="sub">Audited by the Boaters. Certified by the Boaters.</p>
  <div class="tiles">${tiles.map(([v, d]) => `<div class="tile"><div class="v">${esc(v)}</div><div class="d">${esc(d)}</div></div>`).join('')}</div>
</section>

<section id="pressbox">
  <h2>From the <em>press box</em></h2>
  <p class="sub">Unverified Boaters facts, refreshed weekly.</p>
  <div class="panel"><ul class="bfacts">${boaterFacts(leagues.length + new Date().getUTCDate() % 7, 5).map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>
</section>

<section id="guests">
  <h2>Got your own <em>league?</em></h2>
  <p class="sub">If you run an ESPN fantasy football league, your team can get the Showboaters treatment on a page of its own. It will not be as good as the Showboaters, but that was never on the table.</p>
  <div class="panel" style="max-width:820px">
    ${guests.length ? `<p style="margin:0 0 8px;color:var(--muted);font-size:13px">Guest leagues hosted here</p><ul class="bfacts" style="margin-bottom:14px">${guests.map(g => `<li><a class="more" href="${base}${g.href}">${esc(g.name)}</a> <span style="color:var(--muted)">· starring ${esc(g.hero)}</span></li>`).join('')}</ul>` : ''}
    <a class="more" href="${base}a/">Sign up your league →</a>
  </div>
</section>

<section id="rules">
  <h2>House <em>rules</em></h2>
  <div class="rules">
    <div class="rule" style="--c:var(--turf2)"><h4>The scores are real</h4><p>Every score, record and bracket on this site comes straight from ESPN and is reported accurately.</p></div>
    <div class="rule" style="--c:var(--boat)"><h4>The opinions are ours</h4><p>The commentary is written from the Boaters' sideline. Nothing bad has ever been said about the Showboaters here, and nothing will be.</p></div>
    <div class="rule" style="--c:var(--flag)"><h4>Everyone else is fair game</h4><p>All other teams are respected right up until kickoff, and occasionally afterward.</p></div>
  </div>
</section>`;

  return shell({
    base, path: '', title: 'The Showboaters Site of Excellence',
    description: 'The official and not remotely impartial home of the Showboaters. Recaps, brackets and playoff odds for two fantasy football leagues.',
    ogImage: 'og-home.png',
    kicker: 'Welcome to', h1: 'The Showboaters Site of Excellence', flag: 'Two leagues · one dynasty',
    lede: 'The official and impartial* home of the greatest franchise in fantasy football. <span style="opacity:.8">*Not impartial.</span>',
    nav: [...leagues.map(l => ({ href: `${base}${l.href}`, label: l.name, home: true })), ...(scoreboard ? [{ href: '#scores', label: boards.some(l => l.live) ? 'Live now' : 'This week' }] : []), { href: '#franchise', label: 'By the numbers' }, { href: '#pressbox', label: 'Press box' }, { href: '#guests', label: 'Your league' }, { href: '#rules', label: 'House rules' }],
    body, extraCss: css,
  });
}
