/**
 * cloud.js - optional online storage and sign-in using your own Firebase project (Google).
 * Plain fetch calls to Firebase's documented web APIs (Authentication and Firestore), no extra library.
 * The "API key" and project id used here are meant to be public. Your data is protected by the
 * security rules in firestore.rules, which Google's servers enforce: only you can read or write your own document.
 */
(function (root) {
  'use strict';
  var SKEY = 'pd_session';

  function create(cfg) {
    var apiKey = cfg.apiKey, project = cfg.projectId;
    var AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:', TOKEN = 'https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(apiKey);
    var FS = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(project) + '/databases/(default)/documents';
    var updateTime = null;          // Firestore's version stamp of the document we last read or wrote

    function getSession() { try { return JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch (e) { return null; } }
    function setSession(s) { try { if (s) localStorage.setItem(SKEY, JSON.stringify(s)); else localStorage.removeItem(SKEY); } catch (e) { /* private mode */ } }
    function pack(r) {
      if (!r || !(r.idToken || r.id_token)) return null;
      var exp = +(r.expiresIn || r.expires_in || 3600);
      return { idToken: r.idToken || r.id_token, refreshToken: r.refreshToken || r.refresh_token, expires_at: Math.floor(Date.now() / 1000) + exp, user: { id: r.localId || r.user_id, email: r.email || ((getSession() || {}).user || {}).email } };
    }
    async function call(url, init, token) {
      init = init || {}; init.headers = Object.assign({ 'Content-Type': 'application/json' }, init.headers || {});
      if (token) init.headers.Authorization = 'Bearer ' + token;
      var res = await fetch(url, init), text = await res.text(), body = null;
      try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
      return { ok: res.ok, status: res.status, body: body };
    }
    function why(r, fallback) {
      var m = r && r.body && r.body.error && (r.body.error.message || r.body.error);
      m = typeof m === 'string' ? m : '';
      if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(m)) return 'That email and password do not match.';
      if (/EMAIL_EXISTS/.test(m)) return 'That email already has an account. Try signing in instead.';
      if (/WEAK_PASSWORD/.test(m)) return 'Choose a longer password (at least 6 characters; 10 or more is better).';
      if (/INVALID_EMAIL/.test(m)) return 'That email address does not look right.';
      if (/TOO_MANY_ATTEMPTS/.test(m)) return 'Too many tries. Wait a few minutes and try again.';
      if (/PERMISSION_DENIED|Missing or insufficient permissions/i.test(m)) return 'The database refused this. Check that the security rules from firestore.rules are published.';
      if (/OPERATION_NOT_ALLOWED/.test(m)) return 'Email and password sign-in is not switched on in your Firebase project yet.';
      return m ? m.replace(/_/g, ' ').toLowerCase() : fallback;
    }

    async function signUp(email, password) {
      var r = await call(AUTH + 'signUp?key=' + encodeURIComponent(apiKey), { method: 'POST', body: JSON.stringify({ email: email, password: password, returnSecureToken: true }) });
      if (!r.ok) throw new Error(why(r, 'Could not create the account.'));
      setSession(pack(r.body)); return { signedIn: true };
    }
    async function signIn(email, password) {
      var r = await call(AUTH + 'signInWithPassword?key=' + encodeURIComponent(apiKey), { method: 'POST', body: JSON.stringify({ email: email, password: password, returnSecureToken: true }) });
      if (!r.ok) throw new Error(why(r, 'Could not sign in.'));
      setSession(pack(r.body)); return true;
    }
    async function resetPassword(email) {
      var r = await call(AUTH + 'sendOobCode?key=' + encodeURIComponent(apiKey), { method: 'POST', body: JSON.stringify({ requestType: 'PASSWORD_RESET', email: email }) });
      if (!r.ok) throw new Error(why(r, 'Could not send the reset email.'));
      return true;
    }
    function signOut() { setSession(null); updateTime = null; }

    /** A valid ID token, renewing it quietly before it expires. null = signed out. */
    async function token() {
      var s = getSession(); if (!s) return null;
      if (s.expires_at - 120 > Math.floor(Date.now() / 1000)) return s.idToken;
      var r = await call(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(s.refreshToken) });
      if (!r.ok) { if (r.status >= 400 && r.status < 500) setSession(null); return null; }
      var n = pack(r.body); if (n) { n.user = s.user; setSession(n); return n.idToken; } return null;
    }
    async function signedIn() { return !!(await token()); }
    function user() { var s = getSession(); return s && s.user ? s.user : null; }

    function docUrl() { return FS + '/users/' + encodeURIComponent(user().id); }

    var adapter = {
      kind: 'cloud',
      /** The whole budget is stored as one JSON text field in your own document (users/<your id>). */
      load: async function () {
        var t = await token(); if (!t) throw new Error('Not signed in');
        var r = await call(docUrl(), { method: 'GET' }, t);
        if (r.status === 404) { updateTime = null; return null; }
        if (!r.ok) throw new Error(why(r, 'Could not load your data.'));
        updateTime = r.body.updateTime || null;
        var f = r.body.fields && r.body.fields.data && r.body.fields.data.stringValue;
        try { return f ? JSON.parse(f) : null; } catch (e) { throw new Error('Your saved data could not be read.'); }
      },
      save: async function (state) {
        var t = await token(); if (!t) throw new Error('You are signed out. Sign in again to save.');
        var json = JSON.stringify(state);
        if (json.length > 900000) throw new Error('Your data is too large to save online. Export a backup and remove old history.');
        // Only write if the document is still the version we last saw (or does not exist yet). Stops two devices overwriting each other.
        var pre = updateTime ? 'currentDocument.updateTime=' + encodeURIComponent(updateTime) : 'currentDocument.exists=false';
        var r = await call(docUrl() + '?updateMask.fieldPaths=data&updateMask.fieldPaths=savedAt&' + pre, { method: 'PATCH', body: JSON.stringify({ fields: { data: { stringValue: json }, savedAt: { timestampValue: new Date().toISOString() } } }) }, t);
        if (r.status === 409 || (r.body && r.body.error && /FAILED_PRECONDITION|ABORTED/.test(r.body.error.status || ''))) throw new Error('Your data changed on another device. Reload the page to get the latest, then try again.');
        if (!r.ok) throw new Error(why(r, 'Could not save.'));
        updateTime = r.body.updateTime || updateTime;
      },
      clear: async function () { /* removing online data is a deliberate action in More, never silent */ },
      remove: async function () { var t = await token(); if (!t) return; await call(docUrl(), { method: 'DELETE' }, t); updateTime = null; }
    };
    return { adapter: adapter, signUp: signUp, signIn: signIn, signOut: signOut, resetPassword: resetPassword, signedIn: signedIn, user: user };
  }
  root.PDCloud = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
