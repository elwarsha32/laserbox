/* nesting.js - skyline/bottom-left rectangle packing. Global: Nesting */
(function () {
  const N = {};

  // Skyline packer for one sheet.
  function packSheet(rects, W, H) {
    // rects: [{id, w, h}] already inflated; returns {placed:[{id,x,y,w,h}], left:[...]}
    const placed = [];
    let sky = [{ x: 0, y: 0, w: W }]; // skyline segments, x-sorted

    function fitWidth(idx, w) {
      let width = 0;
      for (let i = idx; i < sky.length; i++) {
        width += sky[i].w;
        if (width >= w) return true;
      }
      return false;
    }
    function maxY(idx, w) {
      let width = 0, y = 0;
      for (let i = idx; i < sky.length; i++) {
        width += sky[i].w;
        y = Math.max(y, sky[i].y);
        if (width >= w) return y;
      }
      return -1;
    }
    function addRect(x, y, w, h) {
      // raise skyline over [x, x+w] to y+h
      const nw = [];
      let covered = false;
      for (const s of sky) {
        const sx0 = s.x, sx1 = s.x + s.w;
        if (sx1 <= x || sx0 >= x + w) { nw.push(s); continue; }
        if (sx0 < x) nw.push({ x: sx0, y: s.y, w: x - sx0 });
        nw.push({ x: Math.max(sx0, x), y: y + h, w: Math.min(sx1, x + w) - Math.max(sx0, x) });
        if (sx1 > x + w) nw.push({ x: x + w, y: s.y, w: sx1 - (x + w) });
        covered = true;
      }
      if (!covered) nw.push({ x, y: y + h, w });
      nw.sort((a, b) => a.x - b.x);
      // merge adjacent same-height
      const merged = [];
      for (const s of nw) {
        const q = merged[merged.length - 1];
        if (q && Math.abs(q.y - s.y) < 1e-9 && Math.abs(q.x + q.w - s.x) < 1e-9) q.w += s.w;
        else merged.push({ ...s });
      }
      sky = merged;
    }

    const left = [];
    for (const r of rects) {
      let best = null;
      for (let i = 0; i < sky.length; i++) {
        if (!fitWidth(i, r.w)) continue;
        const y = maxY(i, r.w);
        if (y < 0 || y + r.h > H) continue;
        if (!best || y < best.y - 1e-9 || (Math.abs(y - best.y) < 1e-9 && sky[i].x < best.x)) {
          best = { x: sky[i].x, y };
        }
      }
      if (best) {
        placed.push({ id: r.id, x: best.x, y: best.y, w: r.w, h: r.h });
        addRect(best.x, best.y, r.w, r.h);
      } else left.push(r);
    }
    return { placed, left };
  }

  // pieces: [{id, w, h, qty}], sheet {w,h}, opts {spacing, margin, angles:[0,90,...]}
  // -> {sheets: [[{id,x,y,w,h,angle}]], unplaced: [{id,w,h}], usedArea, totalArea}
  N.pack = function (pieces, sheet, opts) {
    opts = opts || {};
    const spacing = opts.spacing || 0, margin = opts.margin || 0;
    const angles = (opts.angles && opts.angles.length ? opts.angles : [0]);
    const W = sheet.w - 2 * margin, H = sheet.h - 2 * margin;
    // expand quantities
    let queue = [];
    let seq = 0;
    for (const p of pieces) for (let i = 0; i < (p.qty || 1); i++) queue.push({ id: p.id + '#' + i, base: p.id, w: p.w, h: p.h, pts: p.pts, seq: seq++ });
    // big pieces first
    queue.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);

    const sheets = [];
    const unplaced = [];
    while (queue.length) {
      // build rotation variants per piece; try each piece with each allowed angle
      const inflated = [];
      for (const q of queue) {
        for (const a of angles) {
          const rad = a * Math.PI / 180;
          let rw = Math.abs(q.w * Math.cos(rad)) + Math.abs(q.h * Math.sin(rad));
          let rh = Math.abs(q.w * Math.sin(rad)) + Math.abs(q.h * Math.cos(rad));
          if (q.pts) {
            const c = Math.cos(rad), s = Math.sin(rad), cx = q.w / 2, cy = q.h / 2;
            let a0 = 1e18, b0 = 1e18, a1 = -1e18, b1 = -1e18;
            for (const pt of q.pts) { const dx = pt[0] - cx, dy = pt[1] - cy, X = dx * c - dy * s, Y = dx * s + dy * c; a0 = Math.min(a0, X); a1 = Math.max(a1, X); b0 = Math.min(b0, Y); b1 = Math.max(b1, Y); }
            rw = a1 - a0; rh = b1 - b0;
          }
          inflated.push({ id: q.id, base: q.base, w: rw + spacing, h: rh + spacing, ow: q.w, oh: q.h, angle: a, seq: q.seq });
        }
      }
      // pack greedily: iterate pieces in queue order, best variant each
      let remaining = inflated.slice();
      const chosen = [];
      // group variants by id: take first variant that fits best overall
      const byId = {};
      for (const v of inflated) { (byId[v.id] = byId[v.id] || []).push(v); }
      const order = [];
      const seen = new Set();
      for (const q of queue) { if (!seen.has(q.id)) { seen.add(q.id); order.push(q.id); } }
      // Greedy loop: repeatedly pack the skyline with current best candidates
      let skyQueue = [];
      for (const id of order) for (const v of byId[id]) skyQueue.push(v);
      // Simple approach: feed all variants sorted by size; when a variant of an id is placed, remove other variants of that id
      skyQueue.sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);
      const result = packSheetVariants(skyQueue, W, H);
      const placedIds = new Set(result.placed.map(p => p.id));
      const placements = result.placed.map(p => ({
        id: p.base, uid: p.id,
        x: p.x + margin + spacing / 2, y: p.y + margin + spacing / 2,
        w: p.ow, h: p.oh, angle: p.angle,
        bw: p.w - spacing, bh: p.h - spacing,
      }));
      sheets.push(placements);
      queue = queue.filter(q => !placedIds.has(q.id));
      if (!placements.length) { unplaced.push(...queue.map(q => ({ id: q.base, w: q.w, h: q.h }))); break; }
      if (sheets.length > 100) break; // safety
    }
    return { sheets, unplaced };
  };

  function packSheetVariants(variants, W, H) {
    // variant-aware skyline: try each remaining variant at each skyline position
    let sky = [{ x: 0, y: 0, w: W }];
    const placed = [];
    const alive = new Map(); // id -> [variants]
    for (const v of variants) { if (!alive.has(v.id)) alive.set(v.id, []); alive.get(v.id).push(v); }

    function maxY(idx, w) {
      let width = 0, y = 0;
      for (let i = idx; i < sky.length; i++) { width += sky[i].w; y = Math.max(y, sky[i].y); if (width >= w) return y; }
      return -1;
    }
    function addRect(x, y, w, h) {
      const nw = [];
      for (const s of sky) {
        const sx0 = s.x, sx1 = s.x + s.w;
        if (sx1 <= x || sx0 >= x + w) { nw.push(s); continue; }
        if (sx0 < x) nw.push({ x: sx0, y: s.y, w: x - sx0 });
        nw.push({ x: Math.max(sx0, x), y: y + h, w: Math.min(sx1, x + w) - Math.max(sx0, x) });
        if (sx1 > x + w) nw.push({ x: x + w, y: s.y, w: sx1 - (x + w) });
      }
      nw.sort((a, b) => a.x - b.x);
      const merged = [];
      for (const s of nw) {
        const q = merged[merged.length - 1];
        if (q && Math.abs(q.y - s.y) < 1e-9 && Math.abs(q.x + q.w - s.x) < 1e-9) q.w += s.w;
        else merged.push({ ...s });
      }
      sky = merged;
    }
    while (alive.size) {
      let best = null;
      for (const [id, vars] of alive) {
        for (const v of vars) {
          for (let i = 0; i < sky.length; i++) {
            let width = 0;
            for (let j = i; j < sky.length && width < v.w; j++) width += sky[j].w;
            if (width < v.w) continue;
            const y = maxY(i, v.w);
            if (y < 0 || y + v.h > H) continue;
            const waste = y;
            if (!best || waste < best.score - 1e-9 || (Math.abs(waste - best.score) < 1e-9 && sky[i].x < best.x)) {
              best = { id, v, x: sky[i].x, y, score: waste };
            }
          }
        }
      }
      if (!best) break;
      placed.push({ ...best.v, x: best.x, y: best.y });
      addRect(best.x, best.y, best.v.w, best.v.h);
      alive.delete(best.id);
    }
    return { placed };
  }

  window.Nesting = N;
})();
