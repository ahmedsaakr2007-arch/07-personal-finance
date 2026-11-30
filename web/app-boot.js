/* Envelope web app, part 6: start-up. */
(function () {
  'use strict';
  var h = K.h, EV = window.EV;
  EV.openSearch = function () { EV.search(); };
  document.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); EV.search(); } });
  function start() {
    var portal = document.getElementById('portal'); portal.hidden = false;
    var main = document.getElementById('main'), sb = document.getElementById('sb');
    document.getElementById('menu').addEventListener('click', function () { sb.classList.toggle('open'); });
    var pages = {};
    ['budget', 'overview', 'accounts', 'reports', 'recurring', 'debt', 'invest', 'rules', 'settings'].forEach(function (k) { pages[k] = EV.PAGES[k]; });
    if (!location.hash) location.hash = '#/budget';
    K.router(pages, main, function () { EV.side(); });
    if (window.I18N) I18N.apply();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
