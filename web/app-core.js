/* Envelope web app, part 1: shared helpers, icons, the navy sidebar and the transaction dialogs. */
(function () {
  'use strict';
  var h = K.h, A = K.api;
  var EV = window.EV = {PAGES: {}, cache: {}};
  var I = K.registerIcon;
  I('wallet2', 'M3 7h16a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 7l12-3v3M16 14h3');
  I('envelope', 'M3 6h18v12H3zM3 7l9 7 9-7');
  I('pie', 'M12 3v9h9A9 9 0 0012 3zM10 5a8 8 0 108 8h-8z');
  I('bank', 'M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18');
  I('trend', 'M3 17l6-6 4 4 8-9M15 6h6v6');
  I('repeat', 'M17 2l4 4-4 4M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 01-3 3H3');
  I('rule', 'M4 6h16M4 12h10M4 18h6M17 14l2 2 3-4');
  I('flagi', 'M5 21V4M5 4h12l-2 4 2 4H5');
  I('split', 'M6 3v6a4 4 0 004 4h4a4 4 0 014 4v4M18 17l3 3-3 3M6 3L3 6M6 3l3 3');
  I('swap', 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7');
  I('clock2', 'M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z');
  I('target', 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 16a4 4 0 100-8 4 4 0 000 8zM12 12h.01');
  I('loan', 'M4 7h16v10H4zM12 10v4M9 12h6');
  I('menu2', 'M4 6h16M4 12h16M4 18h16');
  I('upload', 'M12 16V4M7 9l5-5 5 5M4 20h16');
  I('sparkle', 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z');
  I('home2', 'M3 11l9-8 9 8M5 10v10h14V10');

  /* ------------------------------------------------------------ helpers */
  EV.go = function (page, arg) { location.hash = '#/' + page + (arg !== undefined && arg !== null && arg !== '' ? '/' + arg : ''); };
  EV.arg = function () { return decodeURIComponent((location.hash || '').replace(/^#\/?/, '').split('/')[1] || ''); };
  EV.page = function () { return (location.hash || '').replace(/^#\/?/, '').split('/')[0] || 'budget'; };
  K.money = function (n, cur) { return K.num(n || 0, {style: 'currency', currency: cur || 'USD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 2}); };
  EV.T = function (t) { return window.I18N && I18N.t ? I18N.t(t) : t; };
  EV.money = function (n) { return K.money(n || 0); };
  EV.signed = function (n) { return (n > 0 ? '+' : '') + K.money(n || 0); };
  EV.title = function (t, sub, right) { return h('div', {class: 'page-title'}, h('div', null, h('h2', null, t), sub ? h('p', null, sub) : null), right || null); };
  EV.monthName = function (m, short) {
    var p = m.split('-'); var d = new Date(+p[0], +p[1] - 1, 1);
    try { return d.toLocaleDateString(K.locale(), short ? {month: 'short', year: '2-digit'} : {month: 'long', year: 'numeric'}); } catch (e) { return m; }
  };
  EV.addMonth = function (m, n) { var p = m.split('-'); var d = new Date(+p[0], +p[1] - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  EV.day = function (s) { try { return new Date(s + 'T00:00:00').toLocaleDateString(K.locale(), {day: 'numeric', month: 'short', year: 'numeric'}); } catch (e) { return s; } };
  EV.dayShort = function (s) { try { return new Date(s + 'T00:00:00').toLocaleDateString(K.locale(), {day: 'numeric', month: 'short'}); } catch (e) { return s; } };
  EV.qs = function (o) { return Object.keys(o).filter(function (k) { return o[k] !== '' && o[k] !== null && o[k] !== undefined; }).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); };
  EV.num = function (v) { var n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? 0 : n; };
  EV.pillKind = function (c) { return c.available < -0.004 ? 'neg' : c.available < 0.005 ? 'zero' : (c.target && c.target.state === 'underfunded') ? 'warn' : 'pos'; };
  EV.targetText = function (t) {
    if (!t || t.kind === 'none') return '';
    var m = K.money(t.amount), T = EV.T;
    if (t.kind === 'monthly') return T('Fill up to') + ' ' + m + ' ' + T('Each month');
    if (t.kind === 'weekly') return T('Set aside') + ' ' + m + ' ' + T('Every week');
    if (t.kind === 'spending') return T('Set aside') + ' ' + m + ' ' + T('Every month');
    return T('Save') + ' ' + m + ' ' + T('By the target date');
  };
  EV.KINDS = [['checking', 'Checking'], ['savings', 'Savings'], ['cash', 'Cash'], ['credit', 'Credit card'], ['loan', 'Loan'], ['investment', 'Investment'], ['asset', 'Asset']];
  EV.kindName = function (k) { var r = EV.KINDS.filter(function (x) { return x[0] === k; })[0]; return r ? r[1] : k; };
  EV.FLAGS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'];
  EV.COLORS = ['#545BFE', '#41D298', '#01744E', '#E5A100', '#C0392B', '#727484', '#8E4EC6', '#1C1F58'];

  EV.accounts = function (force) {
    if (!force && EV.cache.accounts) return Promise.resolve(EV.cache.accounts);
    return A('accounts').then(function (a) { EV.cache.accounts = a; return a; });
  };
  EV.categories = function (force) {
    if (!force && EV.cache.cats) return Promise.resolve(EV.cache.cats);
    return A('budget').then(function (v) {
      var out = [];
      v.groups.forEach(function (g) { g.categories.forEach(function (c) { out.push({id: c.id, name: c.name, emoji: c.emoji, group: g.name, hidden: c.hidden}); }); });
      EV.cache.cats = out; EV.cache.groups = v.groups; return out;
    });
  };
  EV.catSelect = function (cats, value, blank) {
    var s = h('select', null, h('option', {value: ''}, blank || 'No category'));
    var by = {};
    cats.forEach(function (c) { if (c.hidden) return; (by[c.group] = by[c.group] || []).push(c); });
    Object.keys(by).forEach(function (g) {
      var og = h('optgroup', {label: g});
      by[g].forEach(function (c) { var o = h('option', {value: c.id}, (c.emoji ? c.emoji + ' ' : '') + c.name); if (String(c.id) === String(value)) o.selected = true; og.appendChild(o); });
      s.appendChild(og);
    });
    return s;
  };
  /* A category field you can type into: type a few letters, then Enter or click a row. */
  EV.catPicker = function (cats, value, blank) {
    var list = cats.filter(function (c) { return !c.hidden; });
    var chosen = list.filter(function (c) { return String(c.id) === String(value); })[0] || null;
    function label(c) { return (c.emoji ? c.emoji + ' ' : '') + c.name; }
    var input = h('input', {type: 'text', autocomplete: 'off', class: 'catpick-in', placeholder: blank || 'Type a category', value: chosen ? label(chosen) : '', 'aria-label': 'Category, type to filter'});
    var menu = h('div', {class: 'catpick-menu', hidden: true});
    var wrap = h('div', {class: 'catpick'}, input, menu);
    wrap.value = chosen ? String(chosen.id) : '';
    function pick(c) { chosen = c; wrap.value = c ? String(c.id) : ''; input.value = c ? label(c) : ''; menu.hidden = true; wrap.dispatchEvent(new Event('change')); }
    function draw(q) {
      K.clear(menu);
      var t = (q || '').toLowerCase().trim();
      var hits = list.filter(function (c) { return !t || label(c).toLowerCase().indexOf(t) >= 0 || String(c.group || '').toLowerCase().indexOf(t) >= 0; }).slice(0, 8);
      if (!hits.length) menu.appendChild(h('div', {class: 'catpick-none'}, 'No category matches'));
      hits.forEach(function (c) {
        menu.appendChild(h('button', {type: 'button', class: 'catpick-row' + (chosen && chosen.id === c.id ? ' on' : ''), onclick: function (e) { e.preventDefault(); pick(c); }}, h('span', null, label(c)), h('small', null, c.group || '')));
      });
      menu.hidden = false;
    }
    input.addEventListener('focus', function () { draw(chosen && input.value === label(chosen) ? '' : input.value); });
    input.addEventListener('input', function () { if (chosen) { chosen = null; wrap.value = ''; } draw(input.value); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { menu.hidden = true; input.blur(); }
      if (e.key === 'Enter') { e.preventDefault(); var first = K.$('.catpick-row', menu); if (first) first.click(); }
    });
    input.addEventListener('blur', function () {
      setTimeout(function () {
        menu.hidden = true;
        if (!chosen && input.value.trim()) {
          var t = input.value.toLowerCase().trim();
          var hit = list.filter(function (c) { return label(c).toLowerCase().indexOf(t) >= 0; })[0];
          if (hit) pick(hit);
        }
      }, 120);
    });
    Object.defineProperty(wrap, 'disabled', {set: function (v) { input.disabled = !!v; if (v) menu.hidden = true; }, get: function () { return input.disabled; }});
    return wrap;
  };
  EV.acctSelect = function (accts, value, filter) {
    var s = h('select');
    accts.forEach(function (a) { if (a.closed || (filter && !filter(a))) return; var o = h('option', {value: a.id}, a.name); if (String(a.id) === String(value)) o.selected = true; s.appendChild(o); });
    return s;
  };
  EV.done = function (msg, refresh) { if (msg) K.toast(msg); EV.cache = {}; EV.side(); if (refresh !== false) K.refresh(); };
  EV.segmented = function (items, value, onPick) {
    var box = h('div', {class: 'seg', role: 'group'});
    items.forEach(function (it) {
      var b = h('button', {type: 'button', class: String(it[0]) === String(value) ? 'on' : '', onclick: function () {
        K.$$('button', box).forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); onPick(it[0]); }}, it[1]);
      box.appendChild(b);
    });
    return box;
  };
  EV.bar = function (label, value, max, color, right) {
    return h('div', {class: 'bar-row'}, h('span', {title: label}, label), h('div', {class: 'track'}, h('i', {style: {width: Math.max(2, max ? value / max * 100 : 0) + '%', background: color || 'var(--accent)'}})), h('b', null, right || EV.money(value)));
  };

  /* ------------------------------------------------------------ sidebar */
  var NAV = [['overview', 'home2', 'Home'], ['budget', 'envelope', 'Budget'], ['reports', 'pie', 'Reports'], ['accounts', 'wallet2', 'All accounts']];
  var NAV2 = [['recurring', 'repeat', 'Scheduled'], ['debt', 'loan', 'Debt and loans'], ['invest', 'trend', 'Investments'], ['rules', 'rule', 'Rules and payees'], ['settings', 'cog', 'Settings']];
  EV.side = function () {
    var sb = document.getElementById('sb'); if (!sb) return;
    var name = EV.page(), arg = EV.arg();
    A('accounts').then(function (accts) {
      EV.cache.accounts = accts;
      K.clear(sb);
      sb.appendChild(h('div', {class: 'brandrow'}, h('a', {class: 'brandmark', href: '#/budget'}, h('i', null, K.icon('envelope', 20)), 'Envelope')));
      NAV.forEach(function (n) { sb.appendChild(h('a', {class: 'nav' + (name === n[0] && !(name === 'accounts' && arg) ? ' on' : ''), href: '#/' + n[0], onclick: close}, K.icon(n[1], 18), n[2])); });
      var groups = [['Cash accounts', ['checking', 'savings', 'cash']], ['Credit cards', ['credit']], ['Loans', ['loan']], ['Tracking', ['investment', 'asset']]];
      groups.forEach(function (g) {
        var list = accts.filter(function (a) { return !a.closed && g[1].indexOf(a.kind) >= 0; });
        if (!list.length) return;
        var sum = list.reduce(function (t, a) { return t + a.balance; }, 0);
        sb.appendChild(h('h6', null, g[0], h('b', null, EV.money(sum))));
        list.forEach(function (a) {
          sb.appendChild(h('a', {class: 'acct' + (name === 'accounts' && String(arg) === String(a.id) ? ' on' : ''), href: '#/accounts/' + a.id, onclick: close},
            h('span', null, a.name), a.pending ? h('em', {class: 'badge info', title: 'Waiting for approval'}, a.pending) : null, h('b', {class: a.balance < 0 ? 'neg' : ''}, EV.money(a.balance))));
        });
      });
      sb.appendChild(h('button', {class: 'addacct', type: 'button', onclick: function () { EV.accountModal(); }}, K.icon('plus', 16), 'Add account'));
      sb.appendChild(h('h6', null, 'Plan'));
      NAV2.forEach(function (n) { sb.appendChild(h('a', {class: 'nav' + (name === n[0] ? ' on' : ''), href: '#/' + n[0], onclick: close}, K.icon(n[1], 18), n[2])); });
      sb.appendChild(h('div', {class: 'sp'}));
      sb.appendChild(h('div', {class: 'sbtools'}, K.langPicker(), h('button', {class: 'icon-btn', title: 'Search (Ctrl K)', 'aria-label': 'Search', onclick: function () { if (EV.openSearch) EV.openSearch(); }}, K.icon('search', 18)), K.themeButton()));
    }, K.fail);
    function close() { sb.classList.remove('open'); }
  };

  /* ----------------------------------------------------------- dialogs */
  EV.accountModal = function () {
    var name = K.input({placeholder: 'For example Everyday Checking'}), kind = K.select(EV.KINDS, 'checking'), open = K.input({type: 'number', step: '0.01', value: '0'});
    var bank = K.input({placeholder: 'Bank or lender'}), apr = K.input({type: 'number', step: '0.1', value: '0'}), minp = K.input({type: 'number', step: '0.01', value: '0'});
    var color = EV.COLORS[0], sw = h('div', {class: 'swatches'});
    EV.COLORS.forEach(function (c) { var b = h('button', {type: 'button', style: {background: c}, 'aria-label': c, class: c === color ? 'on' : '', onclick: function () { color = c; K.$$('button', sw).forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); }}); sw.appendChild(b); });
    var extra = h('div', {class: 'form-grid'}, K.field('Interest rate (APR %)', apr, 'For cards and loans'), K.field('Minimum payment', minp));
    var hint = h('p', {class: 'muted'}, '');
    function upd() {
      var k = kind.value; extra.hidden = !(k === 'credit' || k === 'loan');
      hint.textContent = k === 'loan' || k === 'investment' || k === 'asset' ? 'This is a tracking account. It counts in net worth but not in your budget.' : 'This account is on budget. Its opening balance goes to Ready to Assign.';
    }
    kind.addEventListener('change', upd); upd();
    var m = K.modal('Add account', h('div', {class: 'stack'}, K.field('Account name', name), h('div', {class: 'form-grid'}, K.field('Type', kind), K.field('Current balance', open, 'Use a negative number for debt')),
      K.field('Bank', bank), extra, K.field('Colour', sw), hint), [
      h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'),
      h('button', {class: 'btn primary', onclick: function () {
        A('account/add', {name: name.value, kind: kind.value, opening: EV.num(open.value), institution: bank.value, color: color, apr: EV.num(apr.value), min_payment: EV.num(minp.value)}).then(function (a) { m.close(); EV.done('Account added', false); EV.go('accounts', a.id || ''); K.refresh(); }, K.fail); }}, 'Add account')]);
  };

  EV.txModal = function (tx, accountId, after) {
    Promise.all([EV.accounts(), EV.categories(), A('payees')]).then(function (r) {
      var accts = r[0], cats = r[1], payees = r[2];
      var isNew = !tx; tx = tx || {account_id: accountId || (accts[0] && accts[0].id), day: K.today(), amount: 0, payee: '', memo: '', cleared: 'uncleared', flag: '', category_id: null, approved: 1};
      var locked = tx.cleared === 'reconciled';
      var acct = EV.acctSelect(accts, tx.account_id), day = K.input({type: 'date', value: tx.day});
      var dl = h('datalist', {id: 'payee-list'}, payees.filter(function (p) { return !p.transfer_account_id; }).map(function (p) { return h('option', {value: p.name}); }));
      var payee = K.input({list: 'payee-list', value: tx.payee || '', placeholder: 'Who was paid?'});
      var dir = tx.amount > 0 ? 'in' : 'out';
      var amt = K.input({type: 'number', step: '0.01', min: '0', value: tx.id ? Math.abs(tx.amount).toFixed(2) : '', placeholder: '0.00'});
      var seg = EV.segmented([['out', 'Outflow'], ['in', 'Inflow']], dir, function (v) { dir = v; });
      var cat = (tx.split || tx.transfer_id) ? EV.catSelect(cats, tx.category_id, 'Needs a category') : EV.catPicker(cats, tx.category_id, 'Type a category');
      if (tx.split) { cat.disabled = true; cat.insertBefore(h('option', {value: ''}, 'Split'), cat.firstChild); cat.selectedIndex = 0; }
      if (tx.transfer_id) cat.disabled = true;
      var memo = K.input({value: tx.memo || '', placeholder: 'Memo'});
      var cleared = h('input', {type: 'checkbox'}); cleared.checked = tx.cleared !== 'uncleared';
      var flag = tx.flag || '', fp = h('div', {class: 'flag-pick'});
      [''].concat(EV.FLAGS).forEach(function (f) {
        var b = h('button', {type: 'button', class: (f || 'none') + ' flag ' + f + (f === flag ? ' on' : ''), 'aria-label': f || 'No flag', onclick: function () { flag = f; K.$$('button', fp).forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); }}, f ? '' : '\u00D7');
        fp.appendChild(b);
      });
      function catVis() { var a = accts.filter(function (x) { return String(x.id) === String(acct.value); })[0]; cat.disabled = !!tx.split || !!tx.transfer_id || !(a && a.on_budget); }
      acct.addEventListener('change', catVis); catVis();
      var body = h('div', {class: 'stack'}, dl,
        locked ? h('p', {class: 'badge warn'}, 'Reconciled. Only the flag can change.') : null,
        h('div', {class: 'form-grid'}, K.field('Account', acct), K.field('Date', day)),
        K.field('Payee', payee),
        h('div', {class: 'form-grid'}, K.field('Direction', seg), K.field('Amount', amt)),
        K.field('Category', cat, tx.transfer_id ? 'Transfers between two budget accounts need no category' : ''),
        K.field('Memo', memo),
        h('label', {class: 'row'}, cleared, h('span', null, 'Cleared with the bank')),
        K.field('Flag', fp));
      var actions = [];
      if (!isNew) {
        actions.push(h('button', {class: 'btn danger', disabled: locked, onclick: function () { K.confirm('Delete this transaction?', 'The category balance changes back.', 'Delete', function () { A('tx/delete', {id: tx.id}).then(function () { m.close(); EV.done('Deleted'); if (after) after(); }, K.fail); }, true); }}, 'Delete'));
        if (!tx.transfer_id && accts.filter(function (x) { return x.id === tx.account_id && x.on_budget; }).length) actions.push(h('button', {class: 'btn ghost', disabled: locked, onclick: function () { m.close(); EV.splitModal(tx, after); }}, K.icon('split', 16), 'Split'));
      }
      actions.push(h('span', {class: 'grow'}));
      actions.push(h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'));
      actions.push(h('button', {class: 'btn primary', onclick: function () {
        var amount = Math.abs(EV.num(amt.value)) * (dir === 'out' ? -1 : 1);
        var p;
        if (isNew) p = A('tx/add', {account_id: +acct.value, day: day.value, payee: payee.value, amount: amount, category_id: cat.disabled || !cat.value ? null : +cat.value, memo: memo.value, cleared: cleared.checked ? 'cleared' : 'uncleared', flag: flag});
        else if (locked) p = A('tx/edit', {id: tx.id, flag: flag});
        else {
          var f = {id: tx.id, day: day.value, payee: payee.value, amount: amount, memo: memo.value, flag: flag, cleared: cleared.checked ? 'cleared' : 'uncleared', approved: true};
          if (!cat.disabled) f.category_id = cat.value ? +cat.value : null;
          p = A('tx/edit', f);
        }
        p.then(function () { m.close(); EV.done(isNew ? 'Transaction added' : 'Saved'); if (after) after(); }, K.fail); }}, isNew ? 'Add transaction' : 'Save'));
      var m = K.modal(isNew ? 'Add transaction' : 'Edit transaction', body, actions);
    }, K.fail);
  };

  EV.splitModal = function (tx, after) {
    EV.categories().then(function (cats) {
      var lines = h('div'), total = Math.abs(tx.amount), sign = tx.amount < 0 ? -1 : 1, left = h('p', {class: 'muted'}, '');
      function row(c, a) {
        var sel = EV.catSelect(cats, c, 'Category'), val = K.input({type: 'number', step: '0.01', min: '0', value: a || ''});
        var r = h('div', {class: 'splitline'}, sel, val, h('button', {class: 'icon-btn', type: 'button', 'aria-label': 'Remove', onclick: function () { r.remove(); upd(); }}, K.icon('x', 16)));
        val.addEventListener('input', upd); lines.appendChild(r); return r;
      }
      function vals() { return K.$$('.splitline', lines).map(function (r) { return {category_id: K.$('select', r).value ? +K.$('select', r).value : null, amount: Math.abs(EV.num(K.$('input', r).value)) * sign}; }); }
      function upd() { var s = vals().reduce(function (t, x) { return t + Math.abs(x.amount); }, 0); var d = Math.round((total - s) * 100) / 100; left.textContent = d === 0 ? 'Fully split' : (d > 0 ? EV.money(d) + ' still to split' : EV.money(-d) + ' too much'); left.className = d === 0 ? 'badge ok' : 'badge warn'; }
      if (tx.split) row(null, 0); else row(tx.category_id, total / 2);
      row(null, total / 2); upd();
      var m = K.modal('Split transaction', h('div', null, h('p', null, tx.payee + ' ' + EV.money(tx.amount)), lines, h('button', {class: 'btn soft sm', type: 'button', onclick: function () { row(null, 0); }}, K.icon('plus', 14), 'Add a line'), left), [
        h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'),
        h('button', {class: 'btn primary', onclick: function () { A('tx/split', {id: tx.id, lines: vals()}).then(function () { m.close(); EV.done('Split saved'); if (after) after(); }, K.fail); }}, 'Save split')]);
    }, K.fail);
  };

  EV.transferModal = function (fromId, after) {
    EV.accounts().then(function (accts) {
      var from = EV.acctSelect(accts, fromId), to = EV.acctSelect(accts, '', null), day = K.input({type: 'date', value: K.today()}), amt = K.input({type: 'number', step: '0.01', min: '0.01'}), memo = K.input({placeholder: 'Memo'});
      var open = accts.filter(function (a) { return !a.closed && String(a.id) !== String(fromId); })[0]; if (open) to.value = open.id;
      EV.categories().then(function (cats) {
        var cat = EV.catSelect(cats, '', 'No category'), catField = K.field('Category', cat, 'Only needed when money moves between a budget and a tracking account');
        var m = K.modal('Transfer money', h('div', {class: 'stack'}, h('div', {class: 'form-grid'}, K.field('From', from), K.field('To', to)), h('div', {class: 'form-grid'}, K.field('Amount', amt), K.field('Date', day)), K.field('Memo', memo), catField), [
          h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'),
          h('button', {class: 'btn primary', onclick: function () { A('transfer', {from_id: +from.value, to_id: +to.value, day: day.value, amount: EV.num(amt.value), memo: memo.value, category_id: cat.value ? +cat.value : null}).then(function () { m.close(); EV.done('Transfer saved'); if (after) after(); }, K.fail); }}, 'Transfer')]);
      });
    }, K.fail);
  };

  EV.empty = function (text) { return h('p', {class: 'empty'}, text); };
})();
