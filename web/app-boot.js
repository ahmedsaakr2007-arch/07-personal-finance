/* Envelope web app, part 6: start-up. */
(function () {
  'use strict';
  function foot(mount) {
    if (mount.querySelector('.appfoot')) return;
    var f = document.createElement('footer');
    f.className = 'appfoot no-print';
    var a = document.createElement('a');
    a.href = '/';
    a.textContent = 'Envelope';
    f.appendChild(a);
    f.appendChild(document.createTextNode(' \u00B7 ' + new Date().getFullYear()));
    mount.appendChild(f);
    if (window.MutationObserver) {
      new MutationObserver(function () {
        if (f.parentNode === mount && mount.lastChild !== f) mount.appendChild(f);
      }).observe(mount, {childList: true});
    }
  }

  var h = K.h, EV = window.EV;
  EV.openSearch = function () { EV.search(); };
  document.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); EV.search(); } });
  EV.signin = function (done) {
    var portal = document.getElementById('portal'); if (portal) portal.hidden = false;
    var main = document.getElementById('main');
    var sb = document.getElementById('sb'); if (sb) sb.style.display = 'none';
    var bar = document.querySelector('.mbar'); if (bar) bar.style.display = 'none';
    var user = 'demo', pass = '', msg = h('div', {class: 'res', hidden: true});
    function submit() {
      K.api('signin', {user: user, pass: pass}).then(function () {
        sessionStorage.setItem('ev_auth', '1'); done();
      }).catch(function (e) { msg.hidden = false; msg.textContent = (e && e.message) || 'Wrong username or password.'; });
    }
    var userIn = h('input', {class: 'input', value: user, 'aria-label': 'Username', oninput: function (e) { user = e.target.value; }});
    var passIn = h('input', {class: 'input', type: 'password', 'aria-label': 'Password', oninput: function (e) { pass = e.target.value; }, onkeydown: function (e) { if (e.key === 'Enter') submit(); }});
    K.clear(main);
    main.appendChild(h('div', {style: {maxWidth: '420px', margin: '10vh auto', padding: '24px'}},
      h('h1', {style: {fontSize: '28px'}}, 'Sign in to Envelope'),
      h('div', {class: 'stack'}, K.field('Username', userIn), K.field('Password', passIn),
        h('button', {class: 'btn primary', type: 'button', onclick: submit}, 'Sign in'), msg),
      h('p', {style: {margin: '14px 0 0', fontSize: '13px', color: 'var(--muted)'}}, 'Demo account: demo \u00b7 demo1234')));
    passIn.focus();
  };

  function start() {
    var portal = document.getElementById('portal'); portal.hidden = false;
    var main = document.getElementById('main'), sb = document.getElementById('sb');
    document.getElementById('menu').addEventListener('click', function () { sb.classList.toggle('open'); });
    var pages = {};
    ['budget', 'overview', 'accounts', 'reports', 'recurring', 'debt', 'invest', 'rules', 'settings'].forEach(function (k) { pages[k] = EV.PAGES[k]; });
    if (!location.hash) location.hash = '#/budget';
    K.router(pages, main, function () { EV.side(); foot(main); });
    if (window.MutationObserver) {
      new MutationObserver(function () {
        var f = main.querySelector('.appfoot');
        if (f && main.lastChild !== f) main.appendChild(f);
        else if (!f) foot(main);
      }).observe(main, {childList: true});
    }
    if (window.I18N) I18N.apply();
  }
  function boot() {
    if (sessionStorage.getItem('ev_auth') === '1') { start(); return; }
    EV.signin(start);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
