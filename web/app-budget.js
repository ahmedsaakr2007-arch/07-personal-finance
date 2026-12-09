/* Envelope web app, part 2: the Budget page (month switcher, Ready to Assign, category table, inspector). */
(function () {
  'use strict';
  var h = K.h, A = K.api, EV = window.EV;
  var S = EV.budgetState = {month: '', sel: null, filter: 'all', shut: {}};
  try { S.shut = JSON.parse(localStorage.getItem('ev_shut') || '{}'); } catch (e) { S.shut = {}; }

  function rtaBox(v) {
    var kind = v.rta < -0.004 ? 'neg' : v.rta < 0.005 ? 'zero' : '';
    var label = kind === 'neg' ? 'Assigned more than you have' : kind === 'zero' ? 'Every dollar has a job' : 'Ready to Assign';
    return h('button', {class: 'rta ' + kind, type: 'button', onclick: function () { rtaModal(v); }, title: 'Assign money'},
      h('div', null, h('b', null, EV.money(v.rta)), h('small', null, label)), kind !== 'zero' ? h('span', {class: 'btn sm'}, kind === 'neg' ? 'Fix' : 'Assign') : null);
  }

  function rtaModal(v) {
    var info = h('div', {class: 'stack'},
      h('p', null, v.rta >= 0.005 ? 'You have ' + EV.money(v.rta) + ' that has no job yet. Pick a quick way to give it one.' : v.rta < -0.004 ? 'You assigned ' + EV.money(-v.rta) + ' more than you have. Move money out of a category to cover it.' : 'All your money is assigned.'),
      h('div', {class: 'quick-list stack'},
        h('button', {class: 'todo', type: 'button', onclick: function () { run('underfunded'); }}, h('i', null, K.icon('target', 18)), h('span', null, h('b', null, 'Underfunded'), h('small', null, 'Fill every goal that still needs money this month'))),
        h('button', {class: 'todo', type: 'button', onclick: function () { run('last_month'); }}, h('i', null, K.icon('repeat', 18)), h('span', null, h('b', null, 'Assigned last month'), h('small', null, 'Repeat last month assignments'))),
        h('button', {class: 'todo', type: 'button', onclick: function () { run('overspent'); }}, h('i', null, K.icon('alert', 18)), h('span', null, h('b', null, 'Cover overspending'), h('small', null, 'Top up categories that are below zero'))),
        h('button', {class: 'todo', type: 'button', onclick: function () { K.confirm('Reset all assignments?', 'Every category goes back to 0 assigned for this month.', 'Reset', function () { run('reset'); }, true); }}, h('i', null, K.icon('x', 18)), h('span', null, h('b', null, 'Reset assigned'), h('small', null, 'Set this month to zero and start again')))));
    var m = K.modal('Ready to Assign', info);
    function run(mode) { A('autoassign', {month: S.month, mode: mode}).then(function (r) { m.close(); K.toast(mode === 'reset' ? 'Assignments reset' : 'Assigned ' + EV.money(r.assigned_now || 0)); K.refresh(); EV.side(); }, K.fail); }
  }

  function moveModal(from, month, cats, rta) {
    var to = EV.catSelect(cats.concat([{id: 1, name: 'Ready to Assign', group: 'Inflow', emoji: ''}]).filter(function (c) { return c.id !== from.id; }), '', 'Choose a category');
    var amt = K.input({type: 'number', step: '0.01', min: '0.01', value: from.available > 0 ? from.available : ''});
    var m = K.modal('Move money from ' + from.name, h('div', {class: 'stack'}, h('p', {class: 'muted'}, 'Available now: ' + EV.money(from.available)), K.field('Move to', to), K.field('Amount', amt)), [
      h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'),
      h('button', {class: 'btn primary', onclick: function () { if (!to.value) { K.toast('Choose where the money goes', 'error'); return; } A('move', {month: month, from_id: from.id, to_id: +to.value, amount: EV.num(amt.value)}).then(function () { m.close(); K.toast('Money moved'); K.refresh(); EV.side(); }, K.fail); }}, 'Move')]);
  }

  function targetModal(c) {
    var kind = c.target_kind || 'none', amt = K.input({type: 'number', step: '0.01', min: '0', value: c.target_amount || ''}), date = K.input({type: 'date', value: c.target_date || ''});
    var seg = EV.segmented([['none', 'None'], ['monthly', 'Monthly'], ['weekly', 'Weekly'], ['by_date', 'By date'], ['spending', 'Spending']], kind, function (v) { kind = v; vis(); });
    var help = h('p', {class: 'muted'}, ''), dateF = K.field('Needed by', date);
    function vis() {
      dateF.hidden = kind !== 'by_date'; amt.disabled = kind === 'none';
      help.textContent = {none: 'No goal for this category.', monthly: 'Put this much into the category every month. Leftover money rolls over.', weekly: 'Set aside this much every week.', by_date: 'Save the full amount by a date. Envelope works out the monthly share.', spending: 'Set aside this much each month for spending. The category resets every month.'}[kind];
    }
    vis();
    var m = K.modal('Goal for ' + c.name, h('div', {class: 'stack'}, seg, help, K.field('Amount', amt), dateF), [
      h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'),
      h('button', {class: 'btn primary', onclick: function () { A('target', {category_id: c.id, kind: kind, amount: EV.num(amt.value), date: date.value || null}).then(function () { m.close(); K.toast('Goal saved'); K.refresh(); }, K.fail); }}, 'Save goal')]);
  }

  function addModal(kind, groups) {
    var name = K.input({placeholder: kind === 'group' ? 'For example Subscriptions' : 'For example Pets'}), emoji = K.input({placeholder: 'Emoji', maxlength: 2, value: ''});
    var grp = K.select(groups.map(function (g) { return [g.id, g.name]; }), groups[0] && groups[0].id);
    var color = EV.COLORS[0], sw = h('div', {class: 'swatches'});
    EV.COLORS.forEach(function (c) { var b = h('button', {type: 'button', style: {background: c}, 'aria-label': c, class: c === color ? 'on' : '', onclick: function () { color = c; K.$$('button', sw).forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); }}); sw.appendChild(b); });
    var body = kind === 'group' ? h('div', {class: 'stack'}, K.field('Group name', name), K.field('Colour', sw)) : h('div', {class: 'stack'}, K.field('Group', grp), K.field('Category name', name), K.field('Emoji', emoji));
    var m = K.modal(kind === 'group' ? 'New category group' : 'New category', body, [
      h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'),
      h('button', {class: 'btn primary', onclick: function () {
        (kind === 'group' ? A('group/add', {name: name.value, color: color}) : A('category/add', {group_id: +grp.value, name: name.value, emoji: emoji.value})).then(function () { m.close(); EV.cache = {}; K.toast('Added'); K.refresh(); }, K.fail); }}, 'Add')]);
  }

  /* ------------------------------------------------------------ inspector */
  /* Below 1181px the envelope inspector sits under the table rather than beside it, so opening a
     category has to bring the panel into view or the click looks like it did nothing. */
  function showInspector(panel) {
    if (window.innerWidth <= 1180 && panel && panel.scrollIntoView) panel.scrollIntoView({block: 'start', behavior: 'smooth'});
  }

  function inspector(v, box, cats) {
    K.clear(box);
    var c = null;
    v.groups.forEach(function (g) { g.categories.forEach(function (x) { if (x.id === S.sel) c = x; }); });
    if (!c) {
      var t = v.totals;
      box.appendChild(h('h3', null, EV.monthName(v.month)));
      box.appendChild(h('div', {class: 'box totals'},
        h('div', {class: 'kv'}, h('span', null, 'Income this month'), h('b', null, EV.money(v.income_month))),
        h('div', {class: 'kv'}, h('span', null, 'Assigned'), h('b', null, EV.money(t.assigned))),
        h('div', {class: 'kv'}, h('span', null, 'Activity'), h('b', null, EV.money(t.activity))),
        h('div', {class: 'kv'}, h('span', null, 'Available'), h('b', null, EV.money(t.available)))));
      var sum = h('div', {class: 'box'});
      box.appendChild(h('div', null, h('label', {class: 'field-label'}, 'This month'), sum));
      A('month/summary?' + EV.qs({month: v.month})).then(function (s) {
        K.clear(sum);
        sum.appendChild(h('div', {class: 'kv'}, h('span', null, 'Total in'), h('b', {class: 'num pos'}, EV.money(s.in))));
        sum.appendChild(h('div', {class: 'kv'}, h('span', null, 'Total out'), h('b', {class: 'num'}, EV.money(s.out))));
        sum.appendChild(h('div', {class: 'kv'}, h('span', null, 'Total left'), h('b', {class: 'num'}, EV.money(s.left))));
        if (s.top.length) {
          sum.appendChild(h('small', {class: 'muted'}, 'Biggest envelopes'));
          s.top.forEach(function (t) { sum.appendChild(h('div', {class: 'kv'}, h('span', null, (t.emoji ? t.emoji + ' ' : '') + t.name), h('b', null, EV.money(t.spent)))); });
        } else {
          sum.appendChild(h('small', {class: 'muted'}, 'Nothing spent from an envelope yet this month'));
        }
      }, K.fail);
      if (v.underfunded > 0.004) box.appendChild(h('button', {class: 'todo warn', type: 'button', onclick: function () { A('autoassign', {month: v.month, mode: 'underfunded'}).then(function (r) { K.toast('Assigned ' + EV.money(r.assigned_now)); K.refresh(); EV.side(); }, K.fail); }}, h('i', null, K.icon('target', 18)), h('span', null, h('b', null, EV.money(v.underfunded) + ' ' + EV.T('Underfunded')), h('small', null, 'Tap to cover all goals from Ready to Assign'))));
      if (v.overspent > 0) box.appendChild(h('div', {class: 'todo bad'}, h('i', null, K.icon('alert', 18)), h('span', null, h('b', null, v.overspent + ' ' + EV.T('Overspent categories')), h('small', null, 'Move money to cover them'))));
      if (v.overspent_prior > 0.004) box.appendChild(h('div', {class: 'note'}, EV.T('Last month you overspent cash categories by') + ' ' + EV.money(v.overspent_prior) + '. ' + EV.T('That money was taken from Ready to Assign.')));
      var note = h('textarea', {rows: 3, placeholder: 'Write a note for this month'}, v.note || '');
      box.appendChild(h('div', null, h('label', {class: 'field-label'}, 'Month note'), note,
        h('button', {class: 'btn soft sm', type: 'button', style: {marginTop: '6px'}, onclick: function () { A('note', {month: v.month, text: note.value}).then(function () { K.toast('Note saved'); }, K.fail); }}, 'Save note')));
      box.appendChild(h('div', {class: 'row'}, K.btn('New group', 'ghost sm', function () { addModal('group', v.groups); }, 'plus'), K.btn('New category', 'ghost sm', function () { addModal('cat', v.groups.filter(function (g) { return g.name !== 'Inflow' && g.name !== 'Credit card payments'; })); }, 'plus'), K.btn('Roll over month', 'ghost sm', function () { rolloverModal(v); }, 'repeat')));
      return;
    }
    var tg = c.target, nm = h('h3', null, (c.emoji ? c.emoji + ' ' : '') + c.name);
    box.appendChild(nm);
    box.appendChild(h('div', {class: 'box'},
      h('div', {class: 'kv'}, h('span', null, 'Left over from last month'), h('b', null, EV.money(c.before))),
      h('div', {class: 'kv'}, h('span', null, 'Assigned this month'), h('b', null, EV.money(c.assigned))),
      h('div', {class: 'kv'}, h('span', null, 'Activity'), h('b', null, EV.money(c.activity))),
      h('div', {class: 'kv'}, h('span', null, 'Available'), h('span', {class: 'pill ' + EV.pillKind(c)}, EV.money(c.available)))));
    var goal = h('div', {class: 'box'});
    if (tg.kind === 'none') goal.appendChild(h('p', {class: 'muted'}, 'No goal yet. A goal tells Envelope how much this category needs.'));
    else {
      goal.appendChild(h('b', null, EV.targetText(tg)));
      goal.appendChild(h('div', {class: 'progress-lg'}, h('i', {style: {width: tg.pct + '%'}})));
      goal.appendChild(h('small', {class: 'muted'}, tg.state === 'funded' ? 'Funded for this month' : EV.money(tg.needed) + ' ' + EV.T('More needed this month')));
    }
    goal.appendChild(h('button', {class: 'btn ghost sm', type: 'button', onclick: function () { targetModal(c); }}, K.icon('target', 14), tg.kind === 'none' ? 'Create a goal' : 'Edit goal'));
    box.appendChild(goal);
    var carryOn = +c.carry_over !== 0;
    box.appendChild(h('div', null, h('label', {class: 'field-label'}, 'Month rollover'),
      h('button', {class: 'btn ghost sm', type: 'button', 'aria-pressed': carryOn ? 'true' : 'false', onclick: function () {
        A('category/carry', {id: c.id, carry_over: !carryOn}).then(function () {
          K.toast(carryOn ? 'Leftover will go back to Ready to Assign' : 'Leftover will carry into next month');
          EV.cache = {}; K.refresh();
        }, K.fail);
      }}, K.icon('repeat', 14), carryOn ? 'Leftover carries over' : 'Leftover goes back to Ready to Assign'),
      h('small', {class: 'muted'}, carryOn ? 'What is left in this envelope stays in it next month.' : 'What is left in this envelope returns to Ready to Assign when the month is rolled over.')));

    var quick = h('div', {class: 'quick'});
    if (tg.needed > 0.004) quick.appendChild(h('button', {type: 'button', onclick: function () { A('assign', {month: v.month, category_id: c.id, amount: c.assigned + tg.needed}).then(function () { K.refresh(); EV.side(); }, K.fail); }}, h('span', null, 'Assign the amount needed'), h('b', null, EV.money(tg.needed))));
    if (c.available < -0.004) quick.appendChild(h('button', {type: 'button', onclick: function () { A('assign', {month: v.month, category_id: c.id, amount: c.assigned - c.available}).then(function () { K.refresh(); EV.side(); }, K.fail); }}, h('span', null, 'Cover overspending from Ready to Assign'), h('b', null, EV.money(-c.available))));
    if (c.available > 0.004) quick.appendChild(h('button', {type: 'button', onclick: function () { moveModal(c, v.month, cats); }}, h('span', null, 'Move money to another category'), h('b', null, EV.money(c.available))));
    quick.appendChild(h('button', {type: 'button', onclick: function () { EV.go('accounts'); setTimeout(function () { EV.regFilter = {category_id: c.id, name: c.name}; K.refresh(); }, 0); }}, h('span', null, 'Show every transaction'), K.icon('chevr', 14)));
    box.appendChild(quick);
    var hist = h('div'), recent = h('div', {class: 'stack'});
    box.appendChild(h('div', null, h('label', {class: 'field-label'}, 'Last 6 months'), hist));
    box.appendChild(h('div', null, h('label', {class: 'field-label'}, 'Recent activity'), recent));
    var note2 = h('textarea', {rows: 2, placeholder: 'Category note'}, c.note || '');
    box.appendChild(h('div', null, h('label', {class: 'field-label'}, 'Category note'), note2, h('div', {class: 'row', style: {marginTop: '6px'}},
      h('button', {class: 'btn soft sm', type: 'button', onclick: function () { A('category/edit', {id: c.id, note: note2.value}).then(function () { K.toast('Saved'); }, K.fail); }}, 'Save note'),
      h('button', {class: 'btn ghost sm', type: 'button', onclick: function () { renameModal(c); }}, K.icon('edit', 14), 'Rename'),
      h('button', {class: 'btn ghost sm', type: 'button', onclick: function () { A('category/edit', {id: c.id, hidden: true}).then(function () { S.sel = null; EV.cache = {}; K.toast('Category hidden'); K.refresh(); }, K.fail); }}, 'Hide'))));
    A('category?' + EV.qs({id: c.id, month: v.month})).then(function (d) {
      var items = d.history.map(function (x) { return {label: EV.monthName(x.month, true), value: Math.max(0, -x.activity), color: 'var(--accent)'}; });
      hist.appendChild(K.bars(items, {height: 130}));
      if (!d.recent.length) recent.appendChild(EV.empty('No transactions yet'));
      d.recent.slice(0, 5).forEach(function (t) {
        recent.appendChild(h('div', {class: 'row between'}, h('span', null, h('b', null, t.payee || 'Transaction'), h('br'), h('small', {class: 'muted'}, EV.day(t.day))), h('b', {class: 'num ' + (t.amount > 0 ? 'pos' : '')}, EV.money(t.amount))));
      });
    }, K.fail);
  }

  function rolloverModal(v) {
    var list = [];
    v.groups.forEach(function (g) { g.categories.forEach(function (c) { if (!c.hidden && +c.carry_over === 0 && c.available > 0.004) list.push(c); }); });
    var body = h('div', {class: 'stack'},
      h('p', {class: 'muted'}, list.length
        ? 'These envelopes have their carry-over switch off. Rolling the month over sends what is left in them back to Ready to Assign:'
        : 'Every envelope carries its leftover into next month, so there is nothing to send back. Turn an envelope\'s rollover switch off to have its leftover return to Ready to Assign.'),
      list.length ? h('div', {class: 'box'}, list.map(function (c) { return h('div', {class: 'kv'}, h('span', null, (c.emoji ? c.emoji + ' ' : '') + c.name), h('b', null, EV.money(c.available))); })) : null);
    var m = K.modal('Roll over ' + EV.monthName(v.month), body, [
      h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Close'),
      list.length ? h('button', {class: 'btn primary', onclick: function () {
        A('month/rollover', {month: v.month}).then(function (r) { m.close(); K.toast('Sent ' + EV.money(r.moved) + ' back to Ready to Assign'); K.refresh(); EV.side(); }, K.fail);
      }}, 'Roll over') : null]);
  }

  function renameModal(c) {
    var name = K.input({value: c.name}), emoji = K.input({value: c.emoji || '', maxlength: 2});
    var m = K.modal('Rename category', h('div', {class: 'stack'}, K.field('Name', name), K.field('Emoji', emoji)), [
      h('button', {class: 'btn ghost', onclick: function () { m.close(); }}, 'Cancel'),
      h('button', {class: 'btn primary', onclick: function () { A('category/edit', {id: c.id, name: name.value, emoji: emoji.value}).then(function () { m.close(); EV.cache = {}; K.refresh(); }, K.fail); }}, 'Save')]);
  }

  /* ---------------------------------------------------------------- page */
  EV.PAGES.budget = function (mount) {
    mount.className = 'main flush';
    K.loading(mount);
    var month = S.month || '';
    Promise.all([A('budget?' + EV.qs({month: month})), EV.categories()]).then(function (r) {
      var v = r[0], cats = r[1]; S.month = v.month;
      v.income_month = v.income_this_month !== undefined ? v.income_this_month : 0;
      return A('register?' + EV.qs({start: v.month + '-01', end: v.month + '-31', limit: 500})).then(function (reg) {
        var inc = 0; reg.rows.forEach(function (t) { if (t.amount > 0 && t.category_id === 1) inc += t.amount; });
        v.income_month = inc; draw(v, cats);
      });
    }, K.fail);
    function draw(v, cats) {
      K.clear(mount);
      var insp = h('aside', {class: 'insp', 'aria-label': 'Inspector'});
      var table = h('div', {class: 'btable'});
      var top = h('div', {class: 'bud-top'},
        h('div', {class: 'monthsw'}, h('button', {class: 'icon-btn', 'aria-label': 'Previous month', onclick: function () { S.month = EV.addMonth(v.month, -1); S.sel = null; K.refresh(); }}, K.icon('chevl', 20)),
          h('h2', null, EV.monthName(v.month)), h('button', {class: 'icon-btn', 'aria-label': 'Next month', onclick: function () { S.month = EV.addMonth(v.month, 1); S.sel = null; K.refresh(); }}, K.icon('chevr', 20))),
        v.month !== K.today().slice(0, 7) ? h('button', {class: 'btn ghost sm', type: 'button', onclick: function () { S.month = ''; S.sel = null; K.refresh(); }}, 'This month') : null,
        rtaBox(v));
      var filters = h('div', {class: 'filters'});
      [['all', 'All'], ['underfunded', 'Underfunded'], ['overspent', 'Overspent'], ['available', 'Money available'], ['goals', 'With a goal']].forEach(function (f) {
        filters.appendChild(h('button', {class: 'fchip' + (S.filter === f[0] ? ' on' : ''), type: 'button', onclick: function () { S.filter = f[0]; drawTable(); K.$$('.fchip', filters).forEach(function (x, i) { x.classList.toggle('on', i === [ 'all', 'underfunded', 'overspent', 'available', 'goals' ].indexOf(S.filter)); }); }}, f[1]));
      });
      filters.appendChild(h('span', {class: 'grow'}));
      filters.appendChild(K.btn('Category', 'ghost sm', function () { addModal('cat', v.groups.filter(function (g) { return g.name !== 'Inflow' && g.name !== 'Credit card payments'; })); }, 'plus'));
      filters.appendChild(K.btn('Group', 'ghost sm', function () { addModal('group', v.groups); }, 'plus'));
      function keep(c) {
        if (c.hidden) return false;
        if (S.filter === 'underfunded') return c.target.needed > 0.004;
        if (S.filter === 'overspent') return c.available < -0.004;
        if (S.filter === 'available') return c.available > 0.004;
        if (S.filter === 'goals') return c.target.kind !== 'none';
        return true;
      }
      function drawTable() {
        K.clear(table);
        table.appendChild(h('div', {class: 'bhead'}, h('span', null, 'Category'), h('span', {class: 'n'}, 'Assigned'), h('span', {class: 'n'}, 'Activity'), h('span', {class: 'n'}, 'Available')));
        v.groups.forEach(function (g) {
          if (g.name === 'Inflow') return;
          var list = g.categories.filter(keep);
          if (!list.length && S.filter !== 'all') return;
          var sum = {a: 0, x: 0, v: 0}; g.categories.forEach(function (c) { if (!c.hidden) { sum.a += c.assigned; sum.x += c.activity; sum.v += c.available; } });
          var shut = S.shut[g.id];
          table.appendChild(h('div', {class: 'brow bgroup' + (shut ? ' shut' : ''), role: 'button', tabindex: 0, onclick: function () { S.shut[g.id] = !shut; localStorage.setItem('ev_shut', JSON.stringify(S.shut)); drawTable(); }},
            h('span', {class: 'nm'}, h('span', {class: 'caret'}, K.icon('chevd', 14)), h('i', {style: {background: g.color}}), g.name), h('span', {class: 'n', 'data-l': 'Assigned'}, EV.money(sum.a)), h('span', {class: 'n', 'data-l': 'Activity'}, EV.money(sum.x)), h('span', {class: 'n', 'data-l': 'Available'}, EV.money(sum.v))));
          if (shut) return;
          list.forEach(function (c) {
            var tg = c.target, hasT = tg.kind !== 'none';
            var inp = h('input', {class: 'asg', type: 'text', inputmode: 'decimal', value: c.assigned.toFixed(2), 'aria-label': 'Assigned for ' + c.name, onclick: function (e) { e.stopPropagation(); this.select(); },
              onkeydown: function (e) { if (e.key === 'Enter') this.blur(); if (e.key === 'Escape') { this.value = c.assigned.toFixed(2); this.blur(); } },
              onchange: function () { A('assign', {month: v.month, category_id: c.id, amount: EV.num(this.value)}).then(function () { K.refresh(); EV.side(); }, function (e) { K.fail(e); K.refresh(); }); }});
            var row = h('div', {class: 'brow' + (S.sel === c.id ? ' sel' : ''), role: 'button', tabindex: 0, onclick: function () { S.sel = S.sel === c.id ? null : c.id; K.$$('.brow.sel', table).forEach(function (x) { x.classList.remove('sel'); }); if (S.sel) row.classList.add('sel'); inspector(v, insp, cats); if (S.sel) showInspector(insp); },
              onkeydown: function (e) { if (e.key === 'Enter') row.click(); }},
              h('span', {class: 'nm'}, h('span', null, (c.emoji ? c.emoji + ' ' : '') + c.name), hasT ? h('div', {class: 'tbar-l ' + (tg.state === 'underfunded' ? 'warn' : '')}, h('i', {style: {width: tg.pct + '%'}})) : null,
                hasT && tg.needed > 0.004 ? h('small', null, EV.money(tg.needed) + ' ' + EV.T('More needed')) : (hasT ? h('small', null, EV.targetText(tg)) : null)),
              h('span', {class: 'n', 'data-l': 'Assigned'}, inp), h('span', {class: 'n', 'data-l': 'Activity'}, EV.money(c.activity)),
              h('span', {class: 'n', 'data-l': 'Available'}, h('button', {class: 'pill ' + EV.pillKind(c), type: 'button', style: {border: 0, cursor: 'pointer'}, 'aria-label': 'Available for ' + c.name, onclick: function (e) { e.stopPropagation(); if (c.available > 0.004) moveModal(c, v.month, cats); else { S.sel = c.id; row.click(); S.sel = c.id; inspector(v, insp, cats); } }}, EV.money(c.available))));
            table.appendChild(row);
          });
        });
        if (!K.$('.brow:not(.bgroup)', table)) table.appendChild(EV.empty('Nothing matches this filter'));
      }
      drawTable(); inspector(v, insp, cats);
      mount.appendChild(h('div', {class: 'bud'}, h('div', {class: 'bud-main'}, top, filters, table), insp));
    }
  };
})();
