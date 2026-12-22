/* Two small SVG charts. Colours are set in CSS (--s1 principal, --s2 interest). */
(function (root) {
  'use strict';
  const W = 640, H = 220, L = 58, R = 12, T = 12, B = 28;

  function niceMax(v) {
    if (v <= 0) return 100;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    return [1, 2, 2.5, 5, 10].map(m => m * p).find(m => m >= v);
  }
  const short = paise => {
    const r = paise / 100;
    if (r >= 1e7) return +(r / 1e7).toFixed(2) + ' Cr';
    if (r >= 1e5) return +(r / 1e5).toFixed(2) + ' L';
    if (r >= 1e3) return +(r / 1e3).toFixed(1) + 'k';
    return String(Math.round(r));
  };
  const y = (v, max) => T + (H - T - B) * (1 - v / max);
  const grid = max => [0, .5, 1].map(f =>
    `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(max * f, max)}" y2="${y(max * f, max)}"/><text x="${L - 8}" y="${y(max * f, max) + 4}" text-anchor="end">₹${short(max * f)}</text>`).join('');
  const xLabels = (points, x) => {
    const step = Math.max(1, Math.ceil(points.length / 7));
    return points.map((p, i) => (points.length - 1 - i) % step ? '' : `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${p.label}</text>`).join('');
  };
  const svg = (label, body) => `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${body}</svg>`;

  /* points: [{label, value, tip}] */
  function line(label, points) {
    const max = niceMax(Math.max(...points.map(p => p.value)));
    const x = i => points.length === 1 ? (L + W - R) / 2 : L + 14 + i * (W - R - L - 28) / (points.length - 1);
    const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value, max)}`).join('');
    const dots = points.map((p, i) => `<g class="hit" tabindex="0" data-tip="${p.tip}"><circle class="target" cx="${x(i)}" cy="${y(p.value, max)}" r="12"/><circle class="dot" cx="${x(i)}" cy="${y(p.value, max)}" r="4"/></g>`).join('');
    return svg(label, grid(max) + `<path class="line" d="${path}"/>` + dots + xLabels(points, x));
  }

  /* points: [{label, a, b, tip}] stacked: a below, b above */
  function stacked(label, points) {
    const max = niceMax(Math.max(...points.map(p => p.a + p.b)));
    const slot = (W - R - L) / points.length, bw = Math.min(28, slot * .6);
    const x = i => L + slot * i + slot / 2;
    const bars = points.map((p, i) => {
      const ya = y(p.a, max), yb = y(p.a + p.b, max), gap = p.a && p.b ? 2 : 0;
      return `<g class="hit" tabindex="0" data-tip="${p.tip}"><rect class="target" x="${x(i) - slot / 2}" y="${T}" width="${slot}" height="${H - T - B}"/>` +
        (p.a ? `<rect class="s1" x="${x(i) - bw / 2}" y="${ya}" width="${bw}" height="${y(0, max) - ya}"/>` : '') +
        (p.b ? `<rect class="s2" x="${x(i) - bw / 2}" y="${yb}" width="${bw}" height="${Math.max(1, ya - yb - gap)}"/>` : '') + '</g>';
    }).join('');
    return svg(label, grid(max) + bars + xLabels(points, x));
  }

  root.Charts = { line, stacked };
})(this);
