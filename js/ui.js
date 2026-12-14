/** ui.js - small shared helpers: money formatting, toast, and the form dialog used everywhere. */
(function (root) {
  'use strict';
  var L = root.PDLogic, esc = root.PDCharts.esc;
  function $(id) { return document.getElementById(id); }

  function money(n, plain) {
    var cur = (root.PDStore.state && root.PDStore.state.profile.currency) || 'GBP', v = +n || 0;
    try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(plain ? Math.abs(v) : v); }
    catch (e) { return (v < 0 ? '-' : '') + v.toFixed(2); }
  }
  function money0(n) { var cur = (root.PDStore.state && root.PDStore.state.profile.currency) || 'GBP'; try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(+n || 0); } catch (e) { return String(Math.round(n)); } }

  var tt = null;
  function toast(msg) {
    var t = $('toast'); if (!t) return; t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(function () { t.hidden = true; }, 3200);
  }

  function field(f) {
    var id = 'f_' + f.k, v = f.value == null ? '' : f.value, h = '';
    if (f.type === 'checkbox') h = '<label class="check"><input type="checkbox" id="' + id + '" ' + (f.value ? 'checked' : '') + '> ' + esc(f.label) + '</label>';
    else {
      h = '<label class="f" for="' + id + '">' + esc(f.label) + '</label>';
      if (f.type === 'select') h += '<select class="in" id="' + id + '">' + f.options.map(function (o) { return '<option value="' + esc(o.v) + '"' + (String(o.v) === String(v) ? ' selected' : '') + '>' + esc(o.l) + '</option>'; }).join('') + '</select>';
      else if (f.type === 'textarea') h += '<textarea class="in" id="' + id + '" rows="3">' + esc(v) + '</textarea>';
      else if (f.type === 'number') h += '<input class="in" id="' + id + '" inputmode="decimal" autocomplete="off" value="' + esc(v) + '"' + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') + '>';
      else h += '<input class="in" id="' + id + '" type="' + (f.type === 'date' ? 'date' : 'text') + '" autocomplete="off" value="' + esc(v) + '"' + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') + '>';
    }
    if (f.hint) h += '<p class="hint">' + esc(f.hint) + '</p>';
    return '<div data-field="' + f.k + '">' + h + '</div>';
  }

  /**
   * Open the form dialog. opts: { title, intro, fields:[...], ok, danger, extra (html) }
   * Field: { k, label, type: text|number|select|checkbox|date|textarea, value, options, hint, required, min, showIf:{k,v} }
   * Resolves with an object of values, or null if cancelled.
   */
  function ask(opts) {
    return new Promise(function (resolve) {
      var dlg = $('dlg'), fields = opts.fields || [];
      dlg.innerHTML = '<form method="dialog" id="dlgForm" novalidate><h2>' + esc(opts.title) + '</h2>' + (opts.intro ? '<p class="sub" style="margin-top:6px">' + esc(opts.intro) + '</p>' : '') +
        fields.map(field).join('') + (opts.extra || '') + '<p class="err" id="dlgErr" role="alert" hidden></p>' +
        '<div class="actions"><button type="button" class="btn" id="dlgNo">Cancel</button><button type="submit" class="btn ' + (opts.danger ? 'danger' : 'primary') + '">' + esc(opts.ok || 'Save') + '</button></div></form>';
      var done = false;
      function finish(v) { if (done) return; done = true; if (dlg.open) dlg.close(); resolve(v); }
      function vis() {
        fields.forEach(function (f) {
          if (!f.showIf) return; var src = $('f_' + f.showIf.k), cur = src ? (src.type === 'checkbox' ? src.checked : src.value) : null;
          dlg.querySelector('[data-field="' + f.k + '"]').hidden = String(cur) !== String(f.showIf.v);
        });
      }
      dlg.onchange = vis; vis();
      $('dlgNo').onclick = function () { finish(null); };
      dlg.oncancel = function (e) { e.preventDefault(); finish(null); };
      $('dlgForm').onsubmit = function (e) {
        e.preventDefault(); var out = {}, bad = '';
        fields.forEach(function (f) {
          var el = $('f_' + f.k), wrap = dlg.querySelector('[data-field="' + f.k + '"]'); if (!el || wrap.hidden) { out[f.k] = f.type === 'number' ? 0 : (f.type === 'checkbox' ? false : ''); return; }
          if (f.type === 'checkbox') out[f.k] = el.checked;
          else if (f.type === 'number') {
            var raw = String(el.value).trim(), n = L.num(raw);
            if (raw === '' && f.required) bad = bad || ('Enter ' + f.label.toLowerCase() + '.');
            else if (raw !== '' && !/^-?[£$€]?\s*[\d,]*\.?\d*$/.test(raw.replace(/\s/g, ''))) bad = bad || (f.label + ' must be a number.');
            else if (f.min != null && n < f.min) bad = bad || (f.label + ' cannot be less than ' + f.min + '.');
            out[f.k] = L.r2(n);
          } else { out[f.k] = String(el.value).trim(); if (f.required && !out[f.k]) bad = bad || ('Enter ' + f.label.toLowerCase() + '.'); }
        });
        var er = $('dlgErr'); if (bad) { er.textContent = bad; er.hidden = false; return; }
        if (opts.validate) { var m = opts.validate(out); if (m) { er.textContent = m; er.hidden = false; return; } }
        finish(out);
      };
      dlg.showModal();
      var first = dlg.querySelector('input:not([type=checkbox]),select,textarea'); if (first) first.focus();
    });
  }
  function confirmBox(title, text, ok, danger) {
    return ask({ title: title, intro: text, fields: [], ok: ok || 'Yes', danger: danger }).then(function (v) { return !!v; });
  }

  root.PDUI = { $: $, esc: esc, money: money, money0: money0, toast: toast, ask: ask, confirmBox: confirmBox };
})(typeof window !== 'undefined' ? window : globalThis);
