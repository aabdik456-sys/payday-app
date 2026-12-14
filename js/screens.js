/** screens.js - what each tab shows. Each screen turns the current state into an HTML string; actions.js handles the buttons. */
(function (root) {
  'use strict';
  var L = root.PDLogic, C = root.PDCharts, U = root.PDUI, esc = U.esc, money = U.money, St = root.PDStore;
  var draft = null;   // unsaved edits on the Budget screen: { take, alloc:{id:value} }
  var closeDraft = null;

  function S() { return St.state; }
  function dot(a) { return '<span class="dot" style="background:' + C.col(a.ci) + '"></span>'; }
  var ROLE = { bills: 'Bills', spending: 'Spending', savings: 'Savings', other: 'Other' };
  function pillFor(level, text) { return '<span class="pill ' + ({ ok: 'good', warn: 'warn', bad: 'bad', info: 'info' }[level] || '') + '">' + esc(text) + '</span>'; }
  function alertsCard(v) {
    return '<section class="card wide"><h2>What needs attention</h2><ul class="alerts">' + v.alerts.map(function (a) { return '<li>' + pillFor(a.level, { ok: 'Clear', warn: 'Check', bad: 'Fix', info: 'Note' }[a.level]) + '<span>' + esc(a.text) + '</span></li>'; }).join('') + '</ul></section>';
  }
  function tip(title, text) {
    if (S().settings.hideTips) return '';
    return '<div class="tip wide"><b>' + esc(title) + '</b>' + text + '<div style="margin-top:8px"><button class="linkbtn" data-act="hideTips">Got it, hide tips</button></div></div>';
  }

  /* ================= Overview ================= */
  function overview(v) {
    var s = S(), plan = v.plan, name = s.profile.name ? ', ' + esc(s.profile.name) : '';
    var h = '<h1 class="page">Hello' + name + '</h1>';
    h += '<div class="tools"><span class="pill">' + esc(L.periodLabel(v.period)) + '</span><span class="muted" style="font-size:14px">' + v.daysLeft + ' day' + (v.daysLeft === 1 ? '' : 's') + ' left in this pay period</span></div>';
    if (L.todayUTC() > v.period.end && !plan.closed || v.daysLeft <= 2) {
      h += '<section class="card wide row sb"><div><h2>' + (L.todayUTC() > v.period.end ? 'This pay period has ended' : 'Your pay period ends soon') + '</h2><p class="sub">Closing it takes a minute and starts your next one.</p></div><a class="btn primary" href="#close" style="text-decoration:none;display:grid;place-items:center">Close period</a></section>';
    }
    var split = plan.takeHome > 0 && v.alloc.length
      ? '<div class="split">' + C.donut(v.alloc, { big: U.money0(plan.takeHome), small: 'take-home' }, 'How your pay is split') + '<div class="legend">' + v.alloc.map(function (a) { return '<div class="row"><span>' + '<span class="dot" style="background:' + C.col(a.ci) + '"></span> ' + esc(a.name) + '</span><b class="num">' + money(a.amount) + '</b></div>'; }).join('') + '</div></div>'
      : '<p class="muted" style="margin-top:10px">Add your take-home pay on the Budget screen and your pay split will appear here.</p>';
    h += '<section class="card"><h2>Where your pay goes</h2><p class="sub">Your plan for this pay period</p><div style="margin-top:12px">' + split + '</div></section>';
    if (v.plannedSpend > 0) {
      var verdict = { good: ['On track', 'good'], warn: ['A little fast', 'warn'], bad: ['Too fast', 'bad'] }[v.pace];
      h += '<section class="card"><div class="row sb"><h2>Spending pace</h2><span class="pill ' + verdict[1] + '">' + verdict[0] + '</span></div>' +
        '<div style="margin-top:16px">' + C.bar(v.used, 1, v.timePct) + '</div><p class="sub" style="margin-top:10px">' + Math.round(v.used * 100) + '% of your spending plan used (' + money(v.spent) + ' of ' + money(v.plannedSpend) + '). The white mark is how much of the period has passed (' + Math.round(v.timePct * 100) + '%).</p></section>';
    }
    if (v.goals.length) {
      h += '<section class="card"><h2>Goals</h2>' + v.goals.slice(0, 4).map(function (g) {
        return '<a class="item" href="#goals/' + g.id + '">' + C.ring(g.pct, g.ci, 52) + '<span class="grow"><span class="t">' + esc(g.name) + '</span><br><span class="s">' + money(g.current) + ' of ' + money(g.target) + (g.linked ? ' · follows ' + esc(g.linked) : '') + '</span></span></a>';
      }).join('') + '</section>';
    }
    h += alertsCard(v);
    var tr = L.trend(s);
    if (tr.length) h += '<section class="card wide"><h2>Planned against spent</h2><p class="sub">Closed pay periods. Amber means you spent more than planned.</p><div style="margin-top:12px">' + C.pairs(tr.slice(-8), money) + '</div></section>';
    h += tip('How Payday works', 'Each pay period you decide how your pay is split between your accounts. As you spend, update your balances and Payday shows how you are doing. When the period ends, close it and start fresh.');
    return h;
  }

  /* ================= Accounts ================= */
  function accountItem(a, sub) {
    return '<a class="item' + (sub ? ' sub' : '') + '" href="#accounts/' + a.id + '">' + dot(a) + '<span class="grow"><span class="t">' + esc(a.name) + '</span><span class="badge">' + (sub ? 'Sub' : ROLE[a.role]) + '</span><br><span class="s">as at ' + esc(L.dmy(L.parse(a.asAt || L.iso(L.todayUTC())))) + (a.include === false ? ' · not in total' : '') + '</span></span><span class="amt">' + money(a.balance) + '</span></a>';
  }
  function accounts() {
    var s = S(), h = '<h1 class="page">Accounts</h1>';
    if (!s.accounts.length) return h + '<section class="card empty wide"><h2>No accounts yet</h2><p>Add the places your money sits, like a current account or savings.</p><p style="margin-top:12px"><button class="btn primary" data-act="addAccount">Add an account</button></p></section>';
    var mains = s.accounts.filter(function (a) { return a.kind === 'main' || !L.acct(s, a.parent); }), list = '';
    mains.forEach(function (m) { list += accountItem(m, false); s.accounts.filter(function (x) { return x.kind === 'sub' && x.parent === m.id; }).forEach(function (c) { list += accountItem(c, true); }); });
    h += '<section class="card wide"><div class="row sb"><div><h2>Total held</h2><p class="sub">Everything you have counted in your total</p></div><span class="big">' + money(L.totalHeld(s)) + '</span></div><div style="margin-top:8px">' + list + '</div></section>';
    h += '<div class="wide"><button class="btn ghost" data-act="addAccount">Add an account</button></div>';
    h += tip('Main and sub accounts', 'A <b>main</b> account takes part in your monthly plan. A <b>sub</b> account sits under another one, like a savings pot or an investment account.');
    return h;
  }
  function accountDetail(id) {
    var s = S(), a = L.acct(s, id); if (!a) return '<section class="card empty wide"><h2>That account is not here</h2><p><a href="#accounts">Back to accounts</a></p></section>';
    var hist = (s.history[a.id] || []).slice(-24).map(function (x) { return x.b; });
    var h = '<p class="wide"><a href="#accounts">‹ All accounts</a></p><section class="card wide"><div class="row">' + dot(a) + '<h1 class="page grow" style="font-size:22px">' + esc(a.name) + '</h1><span class="badge">' + (a.kind === 'sub' ? 'Sub account' : ROLE[a.role]) + '</span></div>' +
      '<div class="big" style="margin-top:10px">' + money(a.balance) + '</div><p class="sub">as at ' + esc(L.dmy(L.parse(a.asAt))) + '</p>' +
      '<div class="tools" style="margin-top:14px"><button class="btn primary" data-act="updateBalance" data-id="' + a.id + '">Update balance</button><button class="btn" data-act="editAccount" data-id="' + a.id + '">Edit details</button></div></section>';
    if (a.invest) {
      var growth = L.r2(L.num(a.balance) - L.num(a.paidIn));
      h += '<section class="card"><h2>Growth</h2><div class="split" style="margin-top:10px;grid-template-columns:1fr 1fr 1fr"><div><span class="sub">Paid in</span><br><b>' + money(a.paidIn) + '</b></div><div><span class="sub">Balance</span><br><b>' + money(a.balance) + '</b></div><div><span class="sub">Growth</span><br><b style="color:' + (growth >= 0 ? 'var(--good)' : 'var(--bad)') + '">' + (growth >= 0 ? '+' : '') + money(growth) + '</b></div></div></section>';
    }
    h += '<section class="card"><h2>Balance over time</h2><div style="margin-top:10px">' + (hist.length > 1 ? C.line(hist, { ci: a.ci, label: a.name + ' balance over time', labels: ['Earliest', 'Now'] }) : '<p class="sub">A line appears here once you have updated this balance a few times.</p>') + '</div></section>';
    var kids = s.accounts.filter(function (x) { return x.parent === a.id; }), gl = s.goals.filter(function (g) { return g.account === a.id; });
    if (kids.length || gl.length) h += '<section class="card"><h2>Connected</h2>' + kids.map(function (k) { return accountItem(k, false); }).join('') + gl.map(function (g) { return '<a class="item" href="#goals/' + g.id + '"><span class="grow"><span class="t">Goal: ' + esc(g.name) + '</span></span></a>'; }).join('') + '</section>';
    return h;
  }

  /* ================= Budget ================= */
  function startDraft(v) {
    draft = { take: String(v.plan.takeHome || ''), alloc: {} };
    S().accounts.forEach(function (a) { draft.alloc[a.id] = String(v.plan.alloc[a.id] || ''); });
  }
  function draftPlan() { var alloc = {}; S().accounts.forEach(function (a) { alloc[a.id] = L.num(draft.alloc[a.id]); }); return { takeHome: L.num(draft.take), alloc: alloc, carry: draftCarry }; }
  var draftCarry = 0;
  function budgetLive() {
    var p = draftPlan(), un = L.unallocated(p), items = S().accounts.map(function (a) { return { amount: Math.max(0, p.alloc[a.id]), ci: a.ci, name: a.name }; }).filter(function (i) { return i.amount > 0; });
    var pill = Math.abs(un) < 0.005 ? '<span class="pill good">Fully planned</span>' : (un > 0 ? '<span class="pill warn">' + money(un) + ' left to plan</span>' : '<span class="pill bad">Over by ' + money(-un) + '</span>');
    return '<div class="split">' + C.donut(items, { big: U.money0(p.takeHome + p.carry), small: 'to plan' }, 'Your plan') + '<div class="stack">' + pill + '<div class="legend">' + items.map(function (i) { return '<div class="row"><span><span class="dot" style="background:' + C.col(i.ci) + '"></span> ' + esc(i.name) + '</span><b class="num">' + money(i.amount) + '</b></div>'; }).join('') + '</div></div></div>';
  }
  function budget(v) {
    var s = S(); if (!draft) startDraft(v); draftCarry = v.plan.carry || 0;
    var h = '<h1 class="page">Budget</h1><div class="tools"><span class="pill">' + esc(L.periodLabel(v.period)) + '</span></div>';
    h += '<section class="card"><h2>Your pay and plan</h2><p class="sub">Change a number and the chart moves straight away. Nothing is saved until you press Save.</p>' +
      '<label class="f" for="bTake">Take-home pay this period</label><input class="in" id="bTake" inputmode="decimal" data-d="take" value="' + esc(draft.take) + '">' +
      (draftCarry > 0 ? '<p class="hint">Plus ' + money(draftCarry) + ' carried over from last period.</p>' : '') +
      '<h2 style="margin-top:18px">Split it between your accounts</h2>' +
      s.accounts.map(function (a) { return '<label class="f" for="bA' + a.id + '">' + dot(a) + ' ' + esc(a.name) + (a.kind === 'sub' ? ' (sub)' : '') + '</label><input class="in" id="bA' + a.id + '" inputmode="decimal" data-d="alloc" data-id="' + a.id + '" value="' + esc(draft.alloc[a.id]) + '">'; }).join('') +
      '<div class="tools" style="margin-top:16px"><button class="btn primary" data-act="savePlan">Save plan</button><button class="btn" data-act="suggestPlan">Suggest a split</button><button class="btn" data-act="resetPlan">Reset</button></div><p class="err" id="bErr" role="alert" hidden></p></section>';
    h += '<section class="card"><h2>Your plan at a glance</h2><div id="bLive" style="margin-top:12px">' + budgetLive() + '</div></section>';
    var active = s.bills.filter(function (b) { return b.active !== false; });
    h += '<section class="card wide"><div class="row sb"><div><h2>Bills</h2><p class="sub">Regular costs, ' + money(L.billsFor(s)) + ' in total</p></div><button class="btn small" data-act="addBill">Add a bill</button></div>' +
      (s.bills.length ? s.bills.map(function (b) { var a = L.acct(s, b.account); return '<button class="item" data-act="editBill" data-id="' + b.id + '"><span class="grow"><span class="t">' + esc(b.name) + '</span>' + (b.active === false ? '<span class="badge">Paused</span>' : '') + '<br><span class="s">' + (a ? 'from ' + esc(a.name) : 'no account chosen') + '</span></span><span class="amt">' + money(b.amount) + '</span></button>'; }).join('') : '<p class="muted" style="margin-top:10px">No bills yet. Add rent, phone, insurance and so on so Payday can check each account is planned enough.</p>') + '</section>';
    h += '<section class="card wide row sb"><div><h2>Went over or under?</h2><p class="sub">Log an extra cost, like a trip paid from savings, so your figures make sense later.</p></div><button class="btn" data-act="addExtra">Add an extra cost</button></section>';
    h += tip('Planning', 'Aim to give every pound a job. Bills first, then everyday spending, then savings. If the chart says <b>left to plan</b>, some of your pay has no job yet.');
    return h;
  }

  /* ================= Goals ================= */
  function goals(v) {
    var h = '<h1 class="page">Goals</h1>';
    if (!v.goals.length) return h + '<section class="card empty wide"><h2>No goals yet</h2><p>Set something to aim for, like an emergency fund or a holiday.</p><p style="margin-top:12px"><button class="btn primary" data-act="addGoal">Add a goal</button></p></section>' + tip('Linking a goal', 'Link a goal to an account and it fills as the balance grows. Leave it unlinked and you update the amount yourself.');
    h += v.goals.map(function (g) {
      return '<a class="card item" style="border-top:1px solid var(--line);border-left:1px solid var(--line);border-right:1px solid var(--line);border-bottom:1px solid var(--line);padding:18px;border-radius:18px" href="#goals/' + g.id + '">' + C.ring(g.pct, g.ci, 68) + '<span class="grow"><span class="t" style="font-size:17px">' + esc(g.name) + '</span><br><span class="s">' + money(g.current) + ' of ' + money(g.target) + '</span><br><span class="s">' + (g.linked ? 'Follows ' + esc(g.linked) : 'You update this one') + (g.months === 0 ? ' · reached' : (g.months ? ' · about ' + g.months + ' period' + (g.months === 1 ? '' : 's') + ' to go' : '')) + '</span></span></a>';
    }).join('');
    h += '<div class="wide"><button class="btn ghost" data-act="addGoal">Add a goal</button></div>';
    return h;
  }
  function goalDetail(id, v) {
    var g = v.goals.find(function (x) { return x.id === id; });
    if (!g) return '<section class="card empty wide"><h2>That goal is not here</h2><p><a href="#goals">Back to goals</a></p></section>';
    var n = g.months != null && g.months > 0 ? Math.min(36, g.months + 1) : 12, pts = L.projection(g.current, g.monthly, n);
    return '<p class="wide"><a href="#goals">‹ All goals</a></p><section class="card wide"><div class="row">' + C.ring(g.pct, g.ci, 84) + '<div class="grow"><h1 class="page" style="font-size:22px">' + esc(g.name) + '</h1><p class="muted">' + money(g.current) + ' of ' + money(g.target) + '</p>' + (g.linked ? '<p class="sub">Follows ' + esc(g.linked) + '</p>' : '<p class="sub">You update this goal yourself</p>') + '</div></div>' +
      '<div class="tools" style="margin-top:14px"><button class="btn primary" data-act="editGoal" data-id="' + g.id + '">Edit goal</button></div></section>' +
      '<section class="card wide"><h2>Where this is heading</h2><p class="sub">' + (g.months === 0 ? 'You have reached this goal.' : (g.monthly > 0 ? 'Adding ' + money(g.monthly) + ' each pay period, you would reach it in about ' + g.months + ' period' + (g.months === 1 ? '' : 's') + '.' : 'Plan an amount for this goal (on the Budget screen for a linked account, or in Edit goal) to see a forecast.')) + '</p><div style="margin-top:12px">' + (g.monthly > 0 ? C.line(pts, { ci: g.ci, target: g.target, label: 'Forecast for ' + g.name, labels: ['Now', '+' + n + ' periods'] }) : '') + '</div></section>';
  }

  /* ================= Close a period ================= */
  function close(v) {
    var s = S(), plan = v.plan;
    if (!closeDraft || closeDraft.key !== v.period.key) { closeDraft = { key: v.period.key, closing: {}, extra: {}, leftover: 'rollover', dont: false }; s.accounts.forEach(function (a) { closeDraft.closing[a.id] = String(a.balance); }); }
    var cl = {}; s.accounts.forEach(function (a) { cl[a.id] = L.num(closeDraft.closing[a.id]); });
    var sum = L.closeSummary(s, plan, cl);
    var h = '<h1 class="page">Close this period</h1><p class="muted wide">' + esc(L.periodLabel(v.period)) + '. Three quick checks, then your next period starts.</p>';
    h += '<section class="card"><h2>1. Update your balances</h2><p class="sub">Type what each account holds now, from your bank app.</p>' + s.accounts.map(function (a) { return '<label class="f" for="cl' + a.id + '">' + dot(a) + ' ' + esc(a.name) + '</label><input class="in" id="cl' + a.id + '" inputmode="decimal" data-c="close" data-id="' + a.id + '" value="' + esc(closeDraft.closing[a.id]) + '">'; }).join('') + '</section>';
    var rows = sum.rows.map(function (r) {
      var d = r.diff, st = Math.abs(d) < 0.005 ? '<span class="pill good">On plan</span>' : (d > 0 ? '<span class="pill warn">' + money(d) + ' over</span>' : '<span class="pill info">' + money(-d) + ' under</span>');
      var ex = '';
      if (d > 0.005) {
        var e = closeDraft.extra[r.id] = closeDraft.extra[r.id] || { amount: String(d), reason: '', from: '', touched: false };
        if (!e.touched) e.amount = String(d);
        ex = '<div class="acc-edit"><b style="font-size:14px">Why did ' + esc(r.name) + ' go over?</b><label class="f" for="ex' + r.id + '">Extra amount</label><input class="in" id="ex' + r.id + '" inputmode="decimal" data-c="exAmt" data-id="' + r.id + '" value="' + esc(e.amount) + '">' +
          '<label class="f" for="er' + r.id + '">Reason</label><input class="in" id="er' + r.id + '" data-c="exReason" data-id="' + r.id + '" value="' + esc(e.reason) + '" placeholder="Weekend trip, car repair, gift">' +
          '<label class="f" for="ef' + r.id + '">Paid for using money from</label><select class="in" id="ef' + r.id + '" data-c="exFrom" data-id="' + r.id + '"><option value="">Just overspent</option>' + s.accounts.filter(function (a) { return a.id !== r.id; }).map(function (a) { return '<option value="' + a.id + '"' + (e.from === a.id ? ' selected' : '') + '>' + esc(a.name) + '</option>'; }).join('') + '</select></div>';
      }
      return '<div style="padding:10px 0;border-top:1px solid var(--line)"><div class="row sb"><b>' + esc(r.name) + '</b>' + st + '</div><p class="sub">Planned ' + money(r.planned) + ' · spent ' + money(r.spent) + '</p>' + ex + '</div>';
    }).join('');
    h += '<section class="card"><h2>2. How did it go?</h2>' + (rows || '<p class="sub">No bills or spending accounts to compare.</p>') + '</section>';
    if (sum.under > 0.005) {
      var mode = s.settings.leftover;
      h += '<section class="card wide" style="border-color:var(--accent)"><h2>3. You have ' + money(sum.under) + ' left over</h2>' + (mode === 'ask'
        ? '<label class="check" style="align-items:flex-start;margin-top:8px"><input type="radio" name="lo" data-c="leftover" value="rollover"' + (closeDraft.leftover === 'rollover' ? ' checked' : '') + '><span><b>Roll it over</b><br><span class="sub">Keep it as spare money in that account</span></span></label>' +
          '<label class="check" style="align-items:flex-start"><input type="radio" name="lo" data-c="leftover" value="plan"' + (closeDraft.leftover === 'plan' ? ' checked' : '') + '><span><b>Add it to next period\'s plan</b><br><span class="sub">Count it as extra money to allocate</span></span></label>' +
          '<label class="check" style="margin-top:6px"><input type="checkbox" data-c="dont"' + (closeDraft.dont ? ' checked' : '') + '> Don\'t ask again, use my choice every time</label><p class="hint">You can switch the question back on in More.</p>'
        : '<p class="sub">Using your saved choice: <b>' + (mode === 'plan' ? 'add it to next period\'s plan' : 'roll it over') + '</b>. You can change this in More.</p>') + '</section>';
    }
    h += '<div class="tools wide"><button class="btn primary" data-act="doClose">Close period</button><a class="btn" href="#overview" style="text-decoration:none;display:grid;place-items:center">Not yet</a></div><p class="err wide" id="clErr" role="alert" hidden></p>';
    return h;
  }

  /* ================= More ================= */
  function more(v, ctx) {
    var s = S(), st = ctx.lock, h = '<h1 class="page">More</h1>';
    h += '<section class="card"><h2>Look and feel</h2><div class="themes" style="margin-top:12px">' + root.PDThemes.list.map(function (t) { return '<button class="theme" data-act="setTheme" data-id="' + t.id + '" aria-pressed="' + (s.settings.theme === t.id) + '"><span class="sw">' + t.swatch.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') + '</span><b>' + esc(t.name) + '</b><span>' + esc(t.note) + '</span></button>'; }).join('') + '</div></section>';
    h += '<section class="card"><h2>Preferences</h2><label class="f" for="pLeft">When you close a period with money left over</label><select class="in" id="pLeft" data-act="setLeftover"><option value="ask"' + (s.settings.leftover === 'ask' ? ' selected' : '') + '>Ask me each time</option><option value="rollover"' + (s.settings.leftover === 'rollover' ? ' selected' : '') + '>Always roll it over</option><option value="plan"' + (s.settings.leftover === 'plan' ? ' selected' : '') + '>Always add it to next period\'s plan</option></select>' +
      '<label class="check" style="margin-top:8px"><input type="checkbox" data-act="toggleTips"' + (s.settings.hideTips ? '' : ' checked') + '> Show tips and hints</label>' +
      '<label class="f" for="pPay">Payday (day of the month)</label><select class="in" id="pPay" data-act="setPayday">' + Array.apply(null, Array(28)).map(function (_, i) { return '<option value="' + (i + 1) + '"' + (s.profile.payday === i + 1 ? ' selected' : '') + '>' + (i + 1) + '</option>'; }).join('') + '</select><p class="hint">Changing this applies from your next pay period.</p></section>';
    var lockH = !st.supported ? '<p class="sub">This browser cannot use Face ID or fingerprint here. You can still use a PIN.</p>' : '';
    h += '<section class="card"><h2>Lock</h2><p class="sub">Ask for ' + esc(ctx.lockLabel) + ' or a PIN when you open Payday. This only hides the screen on this device.</p>' + lockH +
      '<p style="margin-top:8px" id="lockState">' + (st.enabled ? 'Lock is <b>on</b>' + (st.biometric ? ' (' + esc(ctx.lockLabel) + ')' : '') + (st.pin ? ' with a PIN' : '') : 'Lock is <b>off</b>') + '</p>' +
      '<div class="tools" style="margin-top:10px">' + (st.supported ? '<button class="btn" data-act="lockOn">Use ' + esc(ctx.lockLabel) + '</button>' : '') + '<button class="btn" data-act="lockPin">Set a PIN</button>' + (st.enabled ? '<button class="btn danger" data-act="lockOff">Turn lock off</button>' : '') + '</div></section>';
    var cs = ctx.cloud;
    h += '<section class="card"><h2>Where your data is saved</h2>' + (cs
      ? '<p class="sub">Signed in as <b>' + esc(cs.email || '') + '</b>. Your data is saved in your own online account, so your phone and laptop stay in sync.</p><div class="tools" style="margin-top:10px"><button class="btn" data-act="signOut">Sign out</button></div>'
      : '<p class="sub">Saved on <b>this device only</b>. It works fully, but your phone and laptop will not match and clearing the browser would erase it. Download a backup below, or switch on online accounts (see the setup guide).</p>') + '<p class="sub" id="saveState" style="margin-top:8px"></p></section>';
    h += '<section class="card"><h2>Your data</h2><p class="sub">Download a copy any time, or restore from one.</p><div class="tools" style="margin-top:10px"><button class="btn" data-act="exportJson">Download backup</button><button class="btn" data-act="exportCsv">Download as spreadsheet</button><label class="btn" style="display:inline-grid;place-items:center">Restore a backup<input type="file" accept="application/json,.json" id="importFile" hidden></label></div></section>';
    var ex = s.extras.slice().reverse().slice(0, 8), tr = L.trend(s);
    h += '<section class="card wide"><h2>History</h2>' + (tr.length ? '<div style="margin-top:10px">' + C.pairs(tr.slice(-8), money) + '</div>' : '<p class="sub">Closed pay periods will show up here.</p>') +
      '<h2 style="margin-top:16px">Extra costs you logged</h2>' + (ex.length ? ex.map(function (x) { var f = L.acct(s, x.from); return '<div class="item"><span class="grow"><span class="t">' + esc(x.reason) + '</span><br><span class="s">' + esc(L.dmy(L.parse(x.date))) + (f ? ' · from ' + esc(f.name) : '') + '</span></span><span class="amt">' + money(x.amount) + '</span></div>'; }).join('') : '<p class="sub" style="margin-top:6px">None yet.</p>') + '</section>';
    h += '<section class="card wide"><h2>Start again</h2><p class="sub">Erases everything saved ' + (cs ? 'in your online account and ' : '') + 'on this device. Download a backup first.</p><div style="margin-top:10px"><button class="btn danger" data-act="resetAll">Erase everything</button></div></section>';
    return h;
  }

  root.PDScreens = {
    overview: overview, accounts: accounts, accountDetail: accountDetail, budget: budget, budgetLive: budgetLive, goals: goals, goalDetail: goalDetail, close: close, more: more,
    get draft() { return draft; }, resetDraft: function () { draft = null; }, get closeDraft() { return closeDraft; }, resetClose: function () { closeDraft = null; }, startDraft: startDraft, draftPlan: draftPlan
  };
})(typeof window !== 'undefined' ? window : globalThis);
