/* Envelope web app, part 3: Home overview, account registers, reconcile and CSV import. */
(function () {
  'use strict';
  var h = K.h, A = K.api, EV = window.EV;

  /* ---------------------------------------------------------------- Home */
  EV.PAGES.overview = function (mount) {
    mount.className = 'main'; K.loading(mount);
    A('overview').then(function (o) {
      K.clear(mount);
      var nw = o.net_worth;
      var series = o.worth_series.map(function (s) { return {label: EV.monthName(s.day.slice(0, 7), true), value: Math.max(0, s.net + 10000)}; });
      var minNet = Math.min.apply(null, o.worth_series.map(function (s) { return s.net; }));
      series = o.worth_series.map(function (s) { return {label: EV.monthName(s.day.slice(0, 7), true), value: s.net - Math.min(0, minNet) + 1}; });
      var first = o.worth_series[0] ? o.worth_series[0].net : nw.net;
      mount.appendChild(h('div', {class: 'hero-nw'},
        h('div', null, h('small', null, 'Your net worth'), h('div', {class: 'big'}, EV.money(nw.net)),
          h('p', null, (nw.net - first >= 0 ? '+' : '') + EV.money(nw.net - first) + ' since ' + EV.monthName(o.worth_series[0] ? o.worth_series[0].day.slice(0, 7) : o.month, true)),
          h('p', null, EV.money(nw.assets) + ' assets, ' + EV.money(nw.debts) + ' debts'),
          h('div', {class: 'row', style: {marginTop: '12px'}}, K.btn('Open budget', 'primary sm', function () { EV.go('budget'); }, 'envelope'), K.btn('Net worth report', 'ghost sm', function () { EV.go('reports', 'networth'); }, 'trend'))),
        K.line(series, {height: 150})));
      var kp = h('div', {class: 'kpis'},
        K.stat('envelope', 'Ready to Assign', EV.money(o.rta), o.rta > 0.004 ? 'Give every dollar a job' : o.rta < -0.004 ? 'Assigned too much' : 'All assigned', o.rta < -0.004 ? 'var(--bad)' : 'var(--ok)'),
        K.stat('pie', 'Spent this month', EV.money(o.spent), o.spent_prev ? (o.spent <= o.spent_prev ? 'Below last month by ' : 'Above last month by ') + EV.money(Math.abs(o.spent - o.spent_prev)) : '', 'var(--accent)'),
        K.stat('dollar', 'Saving rate', o.saving_rate + '%', 'Last 6 months', 'var(--ok)'),
        K.stat('clock', 'Age of money', o.age + ' days', 'How old the money you spend is', '#B97A00'));
      mount.appendChild(kp);
      var todo = h('div', {class: 'stack'});
      function t(kind, icon, title, sub, fn) { todo.appendChild(h('button', {class: 'todo ' + kind, type: 'button', onclick: fn}, h('i', null, K.icon(icon, 18)), h('span', null, h('b', null, title), h('small', null, sub)))); }
      if (o.pending) t('warn', 'check', o.pending + ' ' + EV.T('Transactions need approval'), 'Review the new transactions in your accounts', function () { EV.regFilter = {pending: true}; EV.go('accounts'); });
      if (o.uncategorized) t('warn', 'tag', o.uncategorized + ' ' + EV.T('Transactions without a category'), 'Add a category so the budget stays right', function () { EV.go('accounts'); });
      if (o.overspent) t('bad', 'alert', o.overspent + ' ' + EV.T('Overspent categories'), 'Move money to cover them', function () { EV.go('budget'); });
      if (o.underfunded > 0.004) t('warn', 'target', EV.money(o.underfunded) + ' ' + EV.T('Underfunded in goals'), 'Your goals need more money this month', function () { EV.go('budget'); });
      var soon = o.upcoming.filter(function (r) { return r.state === 'soon' || r.state === 'late'; });
      if (soon.length) t('ok', 'repeat', soon.length + ' ' + EV.T('Scheduled payments are due soon'), soon.slice(0, 2).map(function (r) { return r.payee; }).join(', '), function () { EV.go('recurring'); });
      if (!todo.children.length) todo.appendChild(h('div', {class: 'note'}, 'Everything is up to date. Nice work.'));
      var accts = h('div', {class: 'grid cols-2'});
      o.accounts.filter(function (a) { return a.kind !== 'loan'; }).slice(0, 8).forEach(function (a) {
        accts.appendChild(h('button', {class: 'acct-card', type: 'button', onclick: function () { EV.go('accounts', a.id); }}, h('i', {style: {background: a.color}}), h('span', null, h('small', null, a.name), h('b', {class: a.balance < 0 ? 'neg' : ''}, EV.money(a.balance)))));
      });
      var parts = o.groups.map(function (g) { return {label: g.name, value: g.spent, color: g.color}; });
      var goals = h('div', {class: 'stack'});
      o.goals.forEach(function (g) { goals.appendChild(h('div', null, h('div', {class: 'row between'}, h('b', null, (g.emoji ? g.emoji + ' ' : '') + g.name), h('span', {class: 'num'}, g.pct + '%')), h('div', {class: 'progress-lg'}, h('i', {style: {width: g.pct + '%', background: g.pct >= 100 ? 'var(--mint)' : g.needed > 0 ? '#E5A100' : 'var(--mint)'}})))); });
      var up = h('div', {class: 'cal-tl'});
      o.upcoming.forEach(function (r) { up.appendChild(h('div', {class: 'tl ' + (r.state === 'late' ? 'late' : r.state === 'soon' ? 'soon' : '')}, h('span', null, EV.dayShort(r.next_date)), h('span', null, h('b', null, r.payee), h('br'), h('small', {class: 'muted'}, r.category || r.account)), h('b', {class: 'n'}, EV.money(r.amount)))); });
      var ie = o.income_expense;
      var maxIe = Math.max.apply(null, ie.map(function (m) { return Math.max(m.income, m.expense); }).concat([1]));
      var ieBox = h('div', {class: 'stack'});
      ie.forEach(function (m) { ieBox.appendChild(h('div', null, h('div', {class: 'row between'}, h('b', null, EV.monthName(m.month, true)), h('span', {class: 'num ' + (m.net >= 0 ? 'pos' : 'neg')}, EV.signed(m.net))),
        EV.bar('Income', m.income, maxIe, 'var(--mint)'), EV.bar('Spending', m.expense, maxIe, 'var(--accent)'))); });
      mount.appendChild(h('div', {class: 'grid cols-2'},
        K.card('Needs your attention', todo), K.card('Accounts', accts, K.btn('See all', 'ghost sm', function () { EV.go('accounts'); })),
        K.card('Spending this month', h('div', {class: 'row'}, K.donut(parts, {center: EV.money(o.spent)}), K.legend(parts.map(function (p) { return {label: p.label, value: EV.money(p.value), color: p.color}; })))),
        K.card('Goals that need you', goals), K.card('Coming up', up, K.btn('Schedule', 'ghost sm', function () { EV.go('recurring'); })), K.card('Income and spending', ieBox)));
    }, K.fail);
  };

  /* ------------------------------------------------------------ registers */
  var R = {sel: {}, q: '', cleared: '', pending: false, cat: null};
  EV.regFilter = null;

  function reconcileModal(a) {
    A('reconcile/info?account_id=' + a.id).then(function (info) {
      var stmt = K.input({type: 'number', step: '0.01', value: info.cleared.toFixed(2)});
      var body = h('div', {class: 'stack'},
        h('p', null, 'Your cleared balance in Envelope is ' + EV.money(info.cleared) + '. Does it match your bank statement?'),
        K.field('Statement balance', stmt, 'If it differs, Envelope adds an adjustment so the numbers agree'),
        h('p', {class: 'muted'}, info.last ? 'Last reconciled on ' + EV.day(info.last) + '.' : 'This account has never been reconciled.'),
        info.history.length ? h('div', {class: 'stack'}, info.history.map(function (x) { return h('div', {class: 'row between'}, h('span', null, EV.day(x.day)), h('span', {class: 'num'}, EV.money(x.statement_balance) + (x.adjustment ? ' (adjusted ' + EV.money(x.adjustment) + ')' : ''))); })) : null);
      var m = K.modal('Reconcile ' + a.name, body, [
        h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'),
        h('button', {class: 'btn primary', onclick: function () { A('reconcile', {account_id: a.id, statement_balance: EV.num(stmt.value)}).then(function (r) { m.close(); EV.done(r.adjustment ? 'Reconciled with an adjustment of ' + EV.money(r.adjustment) : 'Reconciled'); }, K.fail); }}, K.icon('check', 16), 'Finish reconciling')]);
    }, K.fail);
  }

  function importModal(a) {
    var ta = h('textarea', {rows: 8, placeholder: 'date,payee,amount,memo\n2026-11-20,Carrefour,-45.20,Weekly shop'});
    var file = h('input', {type: 'file', accept: '.csv,text/csv', onchange: function () { var f = file.files && file.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { ta.value = String(r.result); }; r.readAsText(f); }});
    var m = K.modal('Import transactions', h('div', {class: 'stack'}, h('p', {class: 'muted'}, 'Use a CSV file with the columns date, payee and amount. Negative amounts are outflows. Duplicates are skipped.'), file, ta), [
      h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'),
      h('button', {class: 'btn primary', onclick: function () { A('import', {account_id: a.id, text: ta.value}).then(function (r) { m.close(); EV.done('Imported ' + r.added + ', skipped ' + r.skipped); }, K.fail); }}, K.icon('upload', 16), 'Import')]);
  }

  EV.PAGES.accounts = function (mount) {
    mount.className = 'main'; K.loading(mount);
    var id = EV.arg() ? +EV.arg() : null;
    if (EV.regFilter) { var f = EV.regFilter; EV.regFilter = null; R.pending = !!f.pending; R.cat = f.category_id ? {id: f.category_id, name: f.name} : null; R.cleared = ''; R.q = ''; }
    else if (R.lastId !== id) { R.pending = false; R.cat = null; R.cleared = ''; R.q = ''; }
    R.lastId = id; R.sel = {};
    Promise.all([EV.accounts(true), EV.categories(), A('register?' + EV.qs({account_id: id, q: R.q, category_id: R.cat ? R.cat.id : '', cleared: R.cleared, pending: R.pending ? '1' : '', limit: 400}))]).then(function (r) {
      draw(r[0], r[1], r[2]);
    }, K.fail);
    function draw(accts, cats, reg) {
      K.clear(mount);
      var a = id ? accts.filter(function (x) { return x.id === id; })[0] : null;
      var rows = reg.rows;
      var top = h('div', {class: 'reg-top'}, h('h2', null, a ? a.name : 'All accounts'));
      if (a) top.appendChild(h('div', {class: 'bal-strip'},
        h('div', null, h('b', null, EV.money(a.cleared)), h('small', null, 'Cleared')), h('span', {class: 'op'}, '+'),
        h('div', null, h('b', null, EV.money(a.uncleared)), h('small', null, 'Uncleared')), h('span', {class: 'op'}, '='),
        h('div', null, h('b', null, EV.money(a.balance)), h('small', null, 'Working balance'))));
      else top.appendChild(h('div', {class: 'bal-strip'}, h('div', null, h('b', null, EV.money(reg.inflow)), h('small', null, 'Inflow shown')), h('div', null, h('b', null, EV.money(reg.outflow)), h('small', null, 'Outflow shown'))));
      mount.appendChild(top);
      var tools = h('div', {class: 'filters'});
      tools.appendChild(K.btn('Add transaction', 'primary sm', function () { EV.txModal(null, id); }, 'plus'));
      tools.appendChild(K.btn('Transfer', 'ghost sm', function () { EV.transferModal(id || (accts[0] && accts[0].id)); }, 'swap'));
      if (a) {
        tools.appendChild(K.btn('Import', 'ghost sm', function () { importModal(a); }, 'upload'));
        if (a.kind !== 'asset') tools.appendChild(K.btn('Reconcile', 'ghost sm', function () { reconcileModal(a); }, 'check'));
        tools.appendChild(K.btn(a.closed ? 'Reopen account' : 'Close account', 'ghost sm', function () { K.confirm((a.closed ? 'Reopen ' : 'Close ') + a.name + '?', a.closed ? 'It returns to the sidebar.' : 'Closed accounts leave the sidebar. History stays.', 'OK', function () { A('account/close', {id: a.id, closed: !a.closed}).then(function () { EV.done('Done', false); EV.go('accounts'); K.refresh(); }, K.fail); }); }, 'lock'));
      }
      var search = h('input', {type: 'search', placeholder: 'Search payee, memo or category', value: R.q, 'aria-label': 'Search', onkeydown: function (e) { if (e.key === 'Enter') { R.q = this.value; K.refresh(); } }, style: {maxWidth: '260px'}});
      tools.appendChild(h('span', {class: 'grow'})); tools.appendChild(search);
      mount.appendChild(tools);
      var chips = h('div', {class: 'filters'});
      [['', 'All'], ['uncleared', 'Uncleared'], ['cleared', 'Cleared'], ['reconciled', 'Reconciled']].forEach(function (c) { chips.appendChild(h('button', {class: 'fchip' + (R.cleared === c[0] && !R.pending ? ' on' : ''), type: 'button', onclick: function () { R.cleared = c[0]; R.pending = false; K.refresh(); }}, c[1])); });
      chips.appendChild(h('button', {class: 'fchip' + (R.pending ? ' on' : ''), type: 'button', onclick: function () { R.pending = !R.pending; K.refresh(); }}, 'Needs approval'));
      if (R.cat) chips.appendChild(h('button', {class: 'fchip on', type: 'button', onclick: function () { R.cat = null; K.refresh(); }}, 'Category: ' + R.cat.name + ' \u00D7'));
      mount.appendChild(chips);
      var bulk = h('div', {class: 'bulkbar', hidden: true}), count = h('b', null, '');
      var reg2 = h('div', {class: 'reg'});
      function selIds() { return Object.keys(R.sel).filter(function (k) { return R.sel[k]; }).map(Number); }
      function upBulk() {
        var n = selIds().length; bulk.hidden = !n; count.textContent = n + ' selected'; K.clear(bulk); bulk.appendChild(count);
        var run = function (action, value, msg) { A('tx/bulk', {ids: selIds(), action: action, value: value}).then(function (r) { EV.done(msg + ' (' + r.done + ')'); }, K.fail); };
        bulk.appendChild(K.btn('Approve', 'ghost sm', function () { run('approve', null, 'Approved'); }, 'check'));
        bulk.appendChild(K.btn('Mark cleared', 'ghost sm', function () { run('clear', null, 'Cleared'); }));
        var cs = EV.catSelect(cats, '', 'Set category'); cs.style.maxWidth = '200px'; cs.addEventListener('change', function () { if (cs.value) run('category', +cs.value, 'Categorized'); });
        bulk.appendChild(cs);
        var fs = h('select', {style: {maxWidth: '130px'}}, h('option', {value: '__'}, 'Flag'), h('option', {value: ''}, 'No flag'), EV.FLAGS.map(function (f) { return h('option', {value: f}, f); }));
        fs.addEventListener('change', function () { if (fs.value !== '__') run('flag', fs.value, 'Flagged'); });
        bulk.appendChild(fs);
        bulk.appendChild(K.btn('Delete', 'ghost sm', function () { K.confirm('Delete ' + n + ' transactions?', 'Reconciled ones are skipped.', 'Delete', function () { run('delete', null, 'Deleted'); }, true); }, 'trash'));
      }
      mount.appendChild(bulk);
      reg2.appendChild(h('div', {class: 'rg-head'}, h('span'), h('span'), h('span', null, 'Date'), h('span', null, 'Payee'), h('span', null, 'Category'), h('span', null, 'Memo'), h('span', {class: 'n'}, 'Outflow'), h('span', {class: 'n'}, 'Inflow'), h('span')));
      rows.forEach(function (t) {
        var cb = h('input', {type: 'checkbox', 'aria-label': 'Select', onclick: function (e) { e.stopPropagation(); R.sel[t.id] = cb.checked; upBulk(); }});
        var clr = h('button', {class: 'clr ' + t.cleared, type: 'button', title: t.cleared, 'aria-label': 'Cleared status', disabled: t.cleared === 'reconciled', onclick: function (e) { e.stopPropagation(); A('tx/edit', {id: t.id, cleared: t.cleared === 'cleared' ? 'uncleared' : 'cleared'}).then(function () { EV.done('', true); }, K.fail); }}, K.icon(t.cleared === 'reconciled' ? 'lock' : 'check', 13));
        var catText = t.split ? 'Split' : t.transfer_id ? 'Transfer' : t.category || (t.category_id === null && (accts.filter(function (x) { return x.id === t.account_id; })[0] || {on_budget: 1}).on_budget ? 'Needs a category' : '');
        var row = h('div', {class: 'rg-row' + (t.approved ? '' : ' unapproved'), role: 'button', tabindex: 0, onclick: function () { EV.txModal(t); }, onkeydown: function (e) { if (e.key === 'Enter') row.click(); }},
          cb, t.flag ? h('i', {class: 'flag ' + t.flag, title: t.flag}) : h('span'), h('span', null, EV.day(t.day)),
          h('span', {class: 'cat', style: {fontWeight: 650}}, t.transfer_id ? h('span', null, K.icon('swap', 14), ' ', t.payee || 'Transfer') : (t.payee || ''), !id ? h('small', {class: 'muted', style: {display: 'block', fontWeight: 400}}, t.account) : null),
          h('span', {class: 'cat' + (catText === 'Needs a category' ? ' none' : '')}, catText), h('span', {class: 'memo'}, t.memo || ''),
          h('span', {class: 'n out'}, t.amount < 0 ? EV.money(-t.amount) : ''), h('span', {class: 'n in'}, t.amount > 0 ? EV.money(t.amount) : ''), clr);
        if (!t.approved) row.appendChild(h('button', {class: 'btn soft sm', type: 'button', style: {gridColumn: '3 / -1', justifySelf: 'start', margin: '0 0 8px'}, onclick: function (e) { e.stopPropagation(); A('tx/edit', {id: t.id, approved: true}).then(function () { EV.done('Approved'); }, K.fail); }}, K.icon('check', 14), 'Approve'));
        else row.style.alignItems = 'center';
        reg2.appendChild(row);
      });
      if (!rows.length) reg2.appendChild(EV.empty('No transactions match'));
      mount.appendChild(reg2);
      if (reg.count > rows.length) mount.appendChild(h('p', {class: 'muted'}, 'Showing the newest ' + rows.length + ' of ' + reg.count + ' transactions. Use search to narrow the list.'));
      K.$$('.rg-row', reg2).forEach(function (r) { if (K.$('.btn.soft', r)) { r.style.gridTemplateRows = 'auto auto'; r.style.paddingTop = '8px'; } });
    }
  };
})();
