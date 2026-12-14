/** charts.js - small hand-written SVG charts. Colours come from the theme (CSS variables), so a theme change recolours everything. */
(function (root) {
  'use strict';
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function col(ci) { return 'var(--c' + (((ci % 6) + 6) % 6) + ')'; }

  /** items: [{ amount, ci, name }]; centre: { big, small }. */
  function donut(items, centre, label) {
    var R = 58, C = 2 * Math.PI * R, total = items.reduce(function (s, i) { return s + i.amount; }, 0), off = 0, parts = '';
    if (total > 0) {
      items.forEach(function (i) {
        var len = i.amount / total * C, gap = items.length > 1 ? Math.min(3, len * 0.4) : 0;
        parts += '<circle cx="80" cy="80" r="' + R + '" style="stroke:' + col(i.ci) + '" stroke-dasharray="' + Math.max(0, len - gap).toFixed(2) + ' ' + C.toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '"/>';
        off += len;
      });
    } else parts = '<circle cx="80" cy="80" r="' + R + '" style="stroke:var(--line)"/>';
    return '<svg class="donut" viewBox="0 0 160 160" role="img" aria-label="' + esc(label || 'Chart') + '"><g transform="rotate(-90 80 80)" fill="none" stroke-width="22">' + parts + '</g>' +
      '<text x="80" y="' + (centre.small ? 79 : 86) + '" text-anchor="middle" font-size="19" font-weight="800" style="fill:var(--ink)">' + esc(centre.big) + '</text>' +
      (centre.small ? '<text x="80" y="98" text-anchor="middle" font-size="11" style="fill:var(--ink-soft)">' + esc(centre.small) + '</text>' : '') + '</svg>';
  }

  function ring(pct, ci, size, text) {
    size = size || 64; var r = size / 2 - 6, C = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
    return '<span class="ring" style="width:' + size + 'px;height:' + size + 'px"><svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="' + Math.round(p * 100) + ' percent"><g transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')" fill="none" stroke-width="8">' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" style="stroke:var(--line)"/>' +
      (p > 0 ? '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" style="stroke:' + col(ci) + '" stroke-dasharray="' + (C * p).toFixed(2) + ' ' + C.toFixed(2) + '" stroke-linecap="round"/>' : '') + '</g></svg><b>' + esc(text == null ? Math.round(p * 100) + '%' : text) + '</b></span>';
  }

  function bar(pct, ci, markPct) {
    return '<div class="bar" role="img" aria-label="' + Math.round(pct * 100) + ' percent"><i style="width:' + (Math.max(0, Math.min(1, pct)) * 100).toFixed(1) + '%;background:' + col(ci) + '"></i>' + (markPct != null ? '<span class="mark" style="left:' + (Math.max(0, Math.min(1, markPct)) * 100).toFixed(1) + '%"></span>' : '') + '</div>';
  }

  /** A line of values with an optional dashed target line. labels: [first, last]. */
  function line(vals, opts) {
    opts = opts || {}; var W = 320, H = 130, P = { l: 4, r: 4, t: 10, b: 6 }, n = vals.length;
    if (n < 2) return '<p class="sub">Not enough points yet to draw a line.</p>';
    var hi = Math.max.apply(null, vals.concat(opts.target != null ? [opts.target] : [])), lo = Math.min.apply(null, vals.concat([opts.zero ? 0 : Infinity]));
    if (hi === lo) { hi += 1; lo -= 1; }
    var pad = (hi - lo) * 0.08; hi += pad; if (!opts.zero) lo -= pad;
    function x(i) { return P.l + (W - P.l - P.r) * (i / (n - 1)); } function y(v) { return P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo)); }
    var pts = vals.map(function (v, i) { return x(i).toFixed(1) + ',' + y(v).toFixed(1); }).join(' ');
    var tl = opts.target != null ? '<line x1="' + P.l + '" x2="' + (W - P.r) + '" y1="' + y(opts.target).toFixed(1) + '" y2="' + y(opts.target).toFixed(1) + '" style="stroke:var(--ink-faint)" stroke-dasharray="5 4"/>' : '';
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(opts.label || 'Line chart') + '">' + tl +
      '<polyline points="' + pts + '" fill="none" style="stroke:' + col(opts.ci || 0) + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
      '<circle cx="' + x(0).toFixed(1) + '" cy="' + y(vals[0]).toFixed(1) + '" r="4" style="fill:' + col(opts.ci || 0) + '"/></svg>' +
      '<div class="row sb sub"><span>' + esc((opts.labels || [])[0] || '') + '</span><span>' + esc((opts.labels || [])[1] || '') + '</span></div>';
  }

  /** Planned (muted) against spent (coloured) for each period. rows: [{label, planned, spent}] */
  function pairs(rows, fmt) {
    var W = 320, H = 150, gap = 14, n = rows.length, bw = Math.min(26, (W - gap * (n + 1)) / (n * 2)), hi = Math.max.apply(null, rows.map(function (r) { return Math.max(r.planned, r.spent); }).concat([1]));
    var out = '<svg class="chart" viewBox="0 0 ' + W + ' ' + (H + 22) + '" role="img" aria-label="Planned and actual spending for each closed period">';
    rows.forEach(function (r, i) {
      var x0 = gap + i * ((W - gap) / n), ph = H * r.planned / hi, sh = H * r.spent / hi, over = r.spent > r.planned + 0.005;
      out += '<rect x="' + x0.toFixed(1) + '" y="' + (H - ph).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, ph).toFixed(1) + '" rx="4" style="fill:var(--line)"><title>' + esc(r.label + ' planned ' + fmt(r.planned)) + '</title></rect>' +
        '<rect x="' + (x0 + bw + 2).toFixed(1) + '" y="' + (H - sh).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, sh).toFixed(1) + '" rx="4" style="fill:' + (over ? 'var(--warn)' : 'var(--c2)') + '"><title>' + esc(r.label + ' spent ' + fmt(r.spent)) + '</title></rect>' +
        '<text x="' + (x0 + bw).toFixed(1) + '" y="' + (H + 16) + '" text-anchor="middle" font-size="10" style="fill:var(--ink-soft)">' + esc(r.label) + '</text>';
    });
    return out + '</svg>';
  }

  root.PDCharts = { donut: donut, ring: ring, bar: bar, line: line, pairs: pairs, esc: esc, col: col };
})(typeof window !== 'undefined' ? window : globalThis);
