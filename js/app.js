/** app.js - starts everything: sign-in (if online), loading, the setup wizard, tabs and events. */
(function (root) {
  'use strict';
  var L = root.PDLogic, U = root.PDUI, St = root.PDStore, SC = root.PDScreens, A = root.PDActions, C = root.PDCharts, $ = U.$, esc = U.esc;
  var cloud = null, route = { tab: 'overview', sub: '' };
  var ICON = {
    overview: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
    accounts: '<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
    goals: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
    budget: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
    more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'
  };
  var TABS = [['overview', 'Overview'], ['accounts', 'Accounts'], ['goals', 'Goals'], ['budget', 'Budget'], ['more', 'More']];
  function svg(k) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[k] + '</svg>'; }

  function parseHash() { var p = location.hash.replace(/^#/, '').split('/'); route = { tab: /^(overview|accounts|goals|budget|more|close)$/.test(p[0]) ? p[0] : 'overview', sub: p[1] || '' }; }
  function go(tab) { if (location.hash === '#' + tab) render(); else location.hash = '#' + tab; }

  function show(which) { $('bar').hidden = which !== 'app'; $('shellWrap').hidden = which !== 'app'; $('wizardHost').hidden = which !== 'wizard'; $('authHost').hidden = which !== 'auth'; $('msgHost').hidden = which !== 'msg'; document.body.classList.toggle('plain', which !== 'app'); }
  function message(title, text, btn, fn) {
    show('msg'); $('msgHost').innerHTML = '<div id="authbox"><h1 class="page">' + esc(title) + '</h1><p class="muted" style="margin:10px 0 16px">' + esc(text) + '</p>' + (btn ? '<button class="btn primary" id="msgBtn">' + esc(btn) + '</button>' : '') + '</div>';
    if (btn) $('msgBtn').onclick = fn;
  }

  /* ---------- chrome ---------- */
  function paintStrip(s) {
    var h = '<a class="chip total" href="#accounts"><span class="l">Total held</span><span class="v">' + U.money(L.totalHeld(s)) + '</span></a>';
    s.accounts.forEach(function (a) { h += '<a class="chip" href="#accounts/' + a.id + '"><span class="l"><span class="dot" style="background:' + C.col(a.ci) + '"></span>' + esc(a.name) + '</span><span class="v">' + U.money(a.balance) + '</span></a>'; });
    $('strip').innerHTML = h;
  }
  function paintTabs() {
    var cur = route.tab === 'close' ? 'overview' : route.tab;
    $('tabs').innerHTML = TABS.map(function (t) { return '<a href="#' + t[0] + '"' + (t[0] === cur ? ' aria-current="page"' : '') + '>' + svg(t[0]) + t[1] + '</a>'; }).join('');
  }
  function sizeHeader() { document.documentElement.style.setProperty('--hdr', $('bar').offsetHeight + 'px'); }

  /* ---------- render ---------- */
  function render() {
    var s = St.state; if (!s || !s.profile.setupDone) return;
    var key = L.periodFor(L.todayUTC(), s.profile.payday).key, had = !!s.plans[key];
    var v = L.view(s);
    if (!had) St.update(function () { /* save the plan that was just created for this period */ });
    if (route.tab !== 'budget') SC.resetDraft();
    if (route.tab !== 'close') SC.resetClose();
    paintStrip(s); paintTabs();
    var ctx = { lock: { supported: ctx_lockSupported, enabled: root.FMLock.status().enabled, biometric: root.FMLock.status().biometric, pin: root.FMLock.status().pin }, lockLabel: root.FMLock.label(), cloud: cloud && cloud.user() };
    var html;
    switch (route.tab) {
      case 'accounts': html = route.sub ? SC.accountDetail(route.sub) : SC.accounts(); break;
      case 'goals': html = route.sub ? SC.goalDetail(route.sub, v) : SC.goals(v); break;
      case 'budget': html = SC.budget(v); break;
      case 'close': html = SC.close(v); break;
      case 'more': html = SC.more(v, ctx); break;
      default: html = SC.overview(v);
    }
    $('app').innerHTML = html; $('lockNow').hidden = !root.FMLock.status().enabled; paintSave(); sizeHeader();
  }
  var ctx_lockSupported = false;
  function paintSave() {
    var el = $('saveState'); if (!el) return;
    var m = { idle: '', saving: 'Saving…', saved: 'All changes saved.', error: 'Could not save: ' + St.error };
    el.textContent = m[St.status] || '';
  }

  /* ---------- events ---------- */
  function wire() {
    var app = $('app');
    app.addEventListener('click', function (e) {
      var el = e.target.closest('[data-act]'); if (!el || el.tagName === 'SELECT' || el.type === 'checkbox') return;
      e.preventDefault(); A.run(el.dataset.act, el);
    });
    app.addEventListener('change', function (e) {
      var el = e.target;
      if (el.id === 'importFile' && el.files[0]) { A.importJson(el.files[0]); el.value = ''; return; }
      if (el.dataset.act && (el.tagName === 'SELECT' || el.type === 'checkbox')) { A.onChange(el); return; }
      var cd = SC.closeDraft, c = el.dataset.c;
      if (c && cd) {
        if (c === 'leftover') cd.leftover = el.value;
        else if (c === 'dont') cd.dont = el.checked;
        else if (c === 'exFrom') { (cd.extra[el.dataset.id] = cd.extra[el.dataset.id] || {}).from = el.value; }
        else if (c === 'close') { cd.closing[el.dataset.id] = el.value; render(); }
      }
    });
    app.addEventListener('input', function (e) {
      var el = e.target, d = SC.draft, cd = SC.closeDraft;
      if (el.dataset.d && d) {
        if (el.dataset.d === 'take') d.take = el.value; else d.alloc[el.dataset.id] = el.value;
        var live = $('bLive'); if (live) live.innerHTML = SC.budgetLive();
      }
      if (el.dataset.c && cd) {
        var id = el.dataset.id, ex = cd.extra[id] = cd.extra[id] || { amount: '', reason: '', from: '', touched: false };
        if (el.dataset.c === 'close') cd.closing[id] = el.value;
        if (el.dataset.c === 'exAmt') { ex.amount = el.value; ex.touched = true; }
        if (el.dataset.c === 'exReason') ex.reason = el.value;
      }
    });
    $('lockNow').onclick = function () { root.FMLock.lockNow(); };
    $('themeBtn').onclick = function () { var ids = root.PDThemes.list.map(function (t) { return t.id; }), cur = St.state.settings.theme, nx = ids[(ids.indexOf(cur) + 1) % ids.length]; root.PDThemes.apply(nx); St.update(function (s) { s.settings.theme = nx; }); render(); };
    window.addEventListener('hashchange', function () { parseHash(); if (St.state && St.state.profile.setupDone) { render(); window.scrollTo(0, 0); } });
    window.addEventListener('resize', sizeHeader);
    St.onStatus(function (st, err) { paintSave(); if (st === 'error') U.toast('Could not save: ' + err); });
  }

  /* ---------- starting up ---------- */
  function startApp() {
    var s = St.state; root.PDThemes.apply(s.settings.theme || root.PDThemes.saved());
    if (!s.profile.setupDone) {
      show('wizard');
      root.PDWizard.start($('wizardHost'), s.profile.name, s.settings.theme, async function (built) {
        built._rev = s._rev; await St.replace(built); parseHash(); show('app'); location.hash = '#overview'; render(); U.toast('You are all set. Welcome to Payday.');
      });
      return;
    }
    show('app'); parseHash(); render();
  }

  function authScreen(mode, note) {
    show('auth'); var up = mode === 'up';
    $('authHost').innerHTML = '<div id="authbox"><h1 class="page">' + (up ? 'Create your account' : 'Welcome back') + '</h1><p class="muted" style="margin:8px 0 4px">' + (up ? 'Your money data is saved in your own private online account so it follows you between phone and laptop.' : 'Sign in to open your Payday.') + '</p>' +
      '<form id="authForm" novalidate><label class="f" for="au_e">Email</label><input class="in" id="au_e" type="email" autocomplete="email" inputmode="email"><label class="f" for="au_p">Password</label><input class="in" id="au_p" type="password" autocomplete="' + (up ? 'new-password' : 'current-password') + '">' +
      (up ? '<p class="hint">At least 8 characters. A short sentence makes a strong password.</p>' : '') +
      '<p class="err" id="au_err" role="alert"' + (note ? '' : ' hidden') + '>' + esc(note || '') + '</p><div class="stack" style="margin-top:16px"><button class="btn primary" type="submit">' + (up ? 'Create account' : 'Sign in') + '</button>' +
      '<button class="linkbtn" type="button" id="au_sw">' + (up ? 'I already have an account' : 'New here? Create an account') + '</button>' + (up ? '' : '<button class="linkbtn" type="button" id="au_fg">Forgot your password?</button>') + '</div></form></div>';
    $('au_sw').onclick = function () { authScreen(up ? 'in' : 'up'); };
    if ($('au_fg')) $('au_fg').onclick = async function () { var e = $('au_e').value.trim(); if (!e) return fail('Type your email above first.'); try { await cloud.resetPassword(e); fail('If that email has an account, a reset link is on its way.', true); } catch (x) { fail(x.message); } };
    function fail(m, ok) { var er = $('au_err'); er.textContent = m; er.hidden = false; er.style.color = ok ? 'var(--good)' : 'var(--bad)'; }
    $('authForm').onsubmit = async function (ev) {
      ev.preventDefault(); var e = $('au_e').value.trim(), p = $('au_p').value;
      if (!/^\S+@\S+\.\S+$/.test(e)) return fail('Enter a valid email address.');
      if (up && p.length < 8) return fail('Choose a password of at least 8 characters.');
      if (!p) return fail('Enter your password.');
      var btn = ev.target.querySelector('button[type=submit]'); btn.disabled = true;
      try { if (up) await cloud.signUp(e, p); else await cloud.signIn(e, p); await loadCloud(); } catch (x) { btn.disabled = false; fail(x.message); }
    };
  }
  async function loadCloud() {
    message('Loading your data…', 'One moment.');
    try {
      await St.init(cloud.adapter);
      if (St.fresh) {
        var local = await St.localAdapter().load();
        if (local && L.sane(local) && local.profile.setupDone) {
          var ok = await U.confirmBox('Move your data online?', 'This device already holds a budget you set up. Move it into your account so it syncs?', 'Move it', false);
          if (ok) await St.replace(local);
        }
      }
      startApp();
    } catch (e) { message('Could not load your data', e.message, 'Try again', loadCloud); }
  }

  async function boot() {
    root.PDThemes.apply(root.PDThemes.saved());
    var cfg = root.PDConfig || {}, online = !!(cfg.apiKey && cfg.projectId);
    ctx_lockSupported = await root.FMLock.supported().catch(function () { return false; });
    wire();
    A.hooks.rerender = render; A.hooks.go = go;
    A.hooks.signOut = function () { cloud.signOut(); location.hash = ''; location.reload(); };
    A.hooks.afterReset = function (restored) { location.hash = ''; location.reload(); };
    root.FMLock.guard(async function () {
      if (online) {
        cloud = root.PDCloud.create({ apiKey: cfg.apiKey, projectId: cfg.projectId });
        if (!(await cloud.signedIn())) return authScreen('in');
        return loadCloud();
      }
      await St.init(St.localAdapter()); startApp();
    });
  }

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* optional */ }); });
  document.addEventListener('DOMContentLoaded', boot);
  root.PDApp = { render: render, go: go };
})(typeof window !== 'undefined' ? window : globalThis);
