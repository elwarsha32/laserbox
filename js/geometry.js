/* geometry.js - finger-joint edge/panel generation. Units: mm. Global: BoxGeo */
(function () {
  const G = {};

  // Edge of length len from (0,0) to (len,0); y+ = outward from the panel.
  // type: 'male' (tabs out) | 'female' (notches in) | 'flat'.
  // Male tabs are drawn kerf wider, female notches kerf narrower, so the
  // laser's beam width brings both back to nominal (snug fit).
  G.edge = function (len, type, t, kerf, targetTab) {
    if (type === 'flat') return [[0, 0], [len, 0]];
    const target = targetTab || Math.max(3 * t, 6);
    let n = Math.max(1, Math.round(len / target));
    if (n % 2 === 0) n += 1; // odd: both end divisions match
    const d = len / n, k = (kerf || 0) / 2;
    const pts = [[0, 0]];
    for (let i = 0; i < n; i++) {
      const x0 = i * d, x1 = (i + 1) * d, even = i % 2 === 0;
      let depth, ax, bx;
      if (type === 'male') {
        depth = even ? t : 0;
        ax = even ? x0 - k : x0 + k;
        bx = even ? x1 + k : x1 - k;
      } else { // female
        depth = even ? -t : 0;
        ax = even ? x0 + k : x0 - k;
        bx = even ? x1 - k : x1 + k;
      }
      if (i === 0) ax = x0;
      if (i === n - 1) bx = x1;
      pts.push([ax, depth], [bx, depth]);
    }
    pts.push([len, 0]);
    const out = [];
    for (const p of pts) {
      const q = out[out.length - 1];
      if (!q || Math.abs(q[0] - p[0]) > 1e-9 || Math.abs(q[1] - p[1]) > 1e-9) out.push(p);
    }
    return out;
  };

  // Closed panel polygon. edges = [top,right,bottom,left] types.
  G.panel = function (w, h, edges, t, kerf, targetTab) {
    const seqs = [
      G.edge(w, edges[0], t, kerf, targetTab),
      G.edge(h, edges[1], t, kerf, targetTab),
      G.edge(w, edges[2], t, kerf, targetTab),
      G.edge(h, edges[3], t, kerf, targetTab),
    ];
    const xf = [
      p => [p[0], -p[1]],
      p => [w + p[1], p[0]],
      p => [w - p[0], h + p[1]],
      p => [-p[1], h - p[0]],
    ];
    const pts = [];
    for (let e = 0; e < 4; e++) {
      const s = seqs[e].map(xf[e]);
      for (let i = (e === 0 ? 0 : 1); i < s.length; i++) pts.push(s[i]);
    }
    return pts;
  };

  G.bbox = function (polys) {
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const poly of polys) for (const p of poly.pts) {
      if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1];
    }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  };

  // Axis-aligned rectangle path helper (slots, living hinge cuts)
  G.rect = function (x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; };

  window.BoxGeo = G;
})();
