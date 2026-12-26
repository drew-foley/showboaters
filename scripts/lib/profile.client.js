// Runs in the browser on the matchup pages: opens a player's profile when their name is clicked.
// The player data is embedded in the page as JSON (see scripts/matchups.mjs).
(() => {
  const P = JSON.parse(document.getElementById('pdata').textContent);
  const dlg = document.getElementById('pd');
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = n => (Math.round(n * 10) / 10).toFixed(1);
  const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  const tile = (v, k) => '<div class="pd-tile"><b>' + E(v) + '</b><span>' + E(k) + '</span></div>';

  function render(p) {
    const meta = [p.pos, p.tn, p.j ? '#' + p.j : ''].filter(Boolean).join(' · ');
    const chips = [
      p.inj ? '<span class="inj inj-' + E(p.inj[0].toLowerCase()) + '">' + E(p.inj[1]) + '</span>' : '<span class="inj inj-ok">Active</span>',
      p.by ? '<span class="chip">' + E(p.by) + '</span>' : '',
    ].join('');
    const tiles = [
      tile(f1(p.pts), 'Season points'),
      p.gp ? tile(f1(p.pts / p.gp), 'Per game') : '',
      p.rank ? tile(p.pos + p.rank, 'Position rank') : '',
      p.own != null ? tile(Math.round(p.own) + '%', 'Rostered') : '',
      p.st != null ? tile(Math.round(p.st) + '%', 'Started') : '',
    ].join('');
    const w = p.wk;
    const week = w ? '<h4>Week ' + w.w + '</h4><div class="pd-wk"><div><span>' + E(w.slot) + '</span>' + E(w.g) + '</div>'
      + '<div class="pd-nums"><span>Projected <b>' + f1(w.proj) + '</b></span><span>Scored <b>' + (w.pts == null ? '–' : f1(w.pts)) + '</b></span></div>'
      + (w.line ? '<div class="pd-line">' + E(w.line) + '</div>' : '') + '</div>' : '';
    const max = Math.max(1, ...p.log.map(r => r[1] || 0));
    const log = p.log.map(r => r[1] == null
      ? '<div class="lg off"><b>' + (r[2] ? 'bye' : '–') + '</b><i></i><span>' + r[0] + '</span></div>'
      : '<div class="lg"><b>' + f1(r[1]) + '</b><i style="height:' + Math.max(2, Math.round(100 * Math.max(0, r[1]) / max)) + '%"></i><span>' + r[0] + '</span></div>').join('');
    const news = p.news.length
      ? '<ul class="pd-news">' + p.news.map(n => '<li><time>' + E(day.format(new Date(n.at))) + '</time><p>' + E(n.text) + '</p></li>').join('') + '</ul>'
        + '<p class="pd-src">Headlines from Rotowire, via ESPN.</p>'
      : '<p class="pd-src">No recent news.</p>';
    return '<div class="pd-in">'
      + '<form method="dialog"><button class="pd-x" aria-label="Close profile">×</button></form>'
      + '<div class="pd-top"><img class="pd-img" src="' + E(p.img) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">'
      + '<div><h3 id="pd-name">' + E(p.n) + '</h3><div class="pd-meta">' + E(meta) + '</div><div class="pd-chips">' + chips + '</div></div></div>'
      + '<div class="pd-tiles">' + tiles + '</div>'
      + week
      + '<h4>Game log · fantasy points by week</h4><div class="pd-log">' + log + '</div>'
      + '<h4>Latest news</h4>' + news
      + '<a class="more" href="' + E(p.url) + '" target="_blank" rel="noopener">Full profile, stats and analysis on ESPN →</a>'
      + '</div>';
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-p]');
    if (b && P[b.dataset.p]) {
      dlg.innerHTML = render(P[b.dataset.p]);
      dlg.showModal();
      dlg.scrollTop = 0;
    } else if (e.target === dlg) {
      dlg.close(); // a click on the dimmed area outside the profile
    }
  });
})();
