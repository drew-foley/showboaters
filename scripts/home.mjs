// Home page: the front door to both leagues.
import { shell, boaterFacts, esc, fmt } from './lib/core.mjs';

export function buildHome(leagues, base) {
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

  const body = `
<div class="welcome">
  <div class="crest-wrap"><img class="crest" src="${base}assets/showboaters.jpg" alt="Showboaters logo" width="604" height="536"></div>
  <div>
    <p>Welcome, friends, rivals, and anyone who was texted this link against their will.</p>
    <p>This is the official home of the Showboaters, the most decorated franchise in fantasy football by our own count. We cover two leagues here with total accuracy about the scores and total devotion to one team.</p>
    <p>Pick a league. Read the recaps. Check the playoff odds. Try not to take it personally.</p>
  </div>
</div>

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
    nav: [...leagues.map(l => ({ href: `${base}${l.href}`, label: l.name, home: true })), { href: '#franchise', label: 'By the numbers' }, { href: '#pressbox', label: 'Press box' }, { href: '#rules', label: 'House rules' }],
    body,
  });
}
