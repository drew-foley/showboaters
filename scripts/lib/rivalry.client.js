// Runs in the browser on the rivalries page: opens the list of every game between two teams.
(function () {
  var data = JSON.parse(document.getElementById('rvdata').textContent);
  var dlg = document.getElementById('rv');
  var KIND = ['', 'Playoffs', 'Consolation', 'Seeding or play-in'];
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function f(n) { return (Math.round(n * 10) / 10).toFixed(1); }
  function open(key) {
    var ids = key.split('-').map(Number), games = data.pairs[key];
    if (!games) return;
    // Show the Boaters on the left when they are one of the two.
    var flip = ids[1] === data.hero;
    var a = flip ? ids[1] : ids[0], b = flip ? ids[0] : ids[1];
    var aw = 0, bw = 0, ap = 0, bp = 0;
    var rows = games.map(function (g) {
      var x = flip ? g[3] : g[2], y = flip ? g[2] : g[3];
      if (x > y) aw++; else if (y > x) bw++;
      ap += x; bp += y;
      return '<tr><td class="when">' + g[0] + ' · wk ' + g[1] + '</td><td>' + (x > y ? '<b>' + f(x) + '</b>' : f(x)) + ' – ' + (y > x ? '<b>' + f(y) + '</b>' : f(y)) + '</td><td>' + esc(x > y ? data.teams[a] : y > x ? data.teams[b] : 'Tie') + '</td><td class="kind">' + KIND[g[4]] + '</td></tr>';
    }).join('');
    dlg.innerHTML = '<div class="rv-in"><button type="button" class="rv-x" aria-label="Close">×</button>' +
      '<h3 id="rv-title">' + esc(data.teams[a]) + ' vs ' + esc(data.teams[b]) + '</h3>' +
      '<div class="rv-rec">' + aw + '–' + bw + '</div>' +
      '<div class="rv-sub">' + games.length + ' games · average score ' + f(ap / games.length) + ' – ' + f(bp / games.length) + '</div>' +
      '<table><tbody>' + rows + '</tbody></table></div>';
    dlg.querySelector('.rv-x').addEventListener('click', function () { dlg.close(); });
    dlg.showModal();
    dlg.scrollTop = 0;
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-k]');
    if (t) open(t.getAttribute('data-k'));
    else if (e.target === dlg) dlg.close();
  });
})();
