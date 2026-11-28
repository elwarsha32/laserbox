/* view3d.js - small self-contained 3D preview (canvas 2D, painter's algorithm).
   No external library, works offline and from file://. Global: View3D
   Scene: {parts:[{key,name,pts:[[x,y]],O,U,V,dir,thick,text:[[[x,y]]]}]}  units mm, Z up. */
(function () {
  const V3 = {};
  const WOOD = [214, 180, 138];
  const LIGHT = (function () { const l = [-0.35, -0.5, 0.78], n = Math.hypot(l[0], l[1], l[2]); return [l[0] / n, l[1] / n, l[2] / n]; })();

  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  V3.buildFaces = function (scene) {
    const faces = [];
    for (const p of scene.parts) {
      const O = p.O, U = p.U, V = p.V, D = p.dir, th = p.thick || 1;
      const at = (q, d) => [
        O[0] + U[0] * q[0] + V[0] * q[1] + D[0] * d,
        O[1] + U[1] * q[0] + V[1] * q[1] + D[1] * d,
        O[2] + U[2] * q[0] + V[2] * q[1] + D[2] * d
      ];
      const n = p.pts.length;
      faces.push({ v: p.pts.map(q => at(q, 0)), n: [-D[0], -D[1], -D[2]], side: false, part: p.key });
      faces.push({ v: p.pts.map(q => at(q, th)), n: [D[0], D[1], D[2]], side: false, part: p.key });
      for (let i = 0; i < n; i++) {
        const a = p.pts[i], b = p.pts[(i + 1) % n];
        const quad = [at(a, 0), at(b, 0), at(b, th), at(a, th)];
        const e1 = [quad[1][0] - quad[0][0], quad[1][1] - quad[0][1], quad[1][2] - quad[0][2]];
        const e2 = [quad[3][0] - quad[0][0], quad[3][1] - quad[0][1], quad[3][2] - quad[0][2]];
        faces.push({ v: quad, n: cross(e1, e2), side: true, part: p.key });
      }
    }
    return faces;
  };

  V3.create = function (canvas) {
    const ctx = canvas.getContext('2d');
    let scene = null, faces = [], yaw = -0.72, pitch = 0.42, zoom = 1;
    let center = [0, 0, 0], radius = 100, spin = false, spinRaf = 0, pend = 0;
    const pointers = new Map();
    let pinchStart = 0, zoomStart = 1;

    function bounds() {
      let x0 = 1e18, y0 = 1e18, z0 = 1e18, x1 = -1e18, y1 = -1e18, z1 = -1e18;
      for (const f of faces) for (const v of f.v) {
        if (v[0] < x0) x0 = v[0]; if (v[1] < y0) y0 = v[1]; if (v[2] < z0) z0 = v[2];
        if (v[0] > x1) x1 = v[0]; if (v[1] > y1) y1 = v[1]; if (v[2] > z1) z1 = v[2];
      }
      if (x0 > x1) return { c: [0, 0, 0], r: 50 };
      const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
      let r = 1;
      for (const f of faces) for (const v of f.v) r = Math.max(r, Math.hypot(v[0] - c[0], v[1] - c[1], v[2] - c[2]));
      return { c, r };
    }

    function resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w: canvas.clientWidth, h: canvas.clientHeight };
    }

    function draw() {
      pend = 0;
      const size = resize();
      const W = size.w, H = size.h;
      ctx.clearRect(0, 0, W, H);
      if (!faces.length) return;
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const f = radius * 4.2;
      const k = Math.min(W, H) * 0.46 / radius * zoom;
      const proj = v => {
        const dx = v[0] - center[0], dy = v[1] - center[1], dz = v[2] - center[2];
        const x1 = dx * cy + dy * sy;
        const y1 = -dx * sy + dy * cy;
        const Xs = x1;
        const Ys = -(dz * cp - y1 * sp);
        const Zs = y1 * cp + dz * sp;
        const s = f / (f + Zs);
        return [W / 2 + Xs * s * k, H / 2 + Ys * s * k, Zs];
      };
      const list = [];
      for (const fc of faces) {
        const pts = [], n = fc.v.length;
        let z = 0, ok = true;
        for (const v of fc.v) {
          const p = proj(v);
          pts.push(p); z += p[2];
          if (!isFinite(p[0]) || !isFinite(p[1])) ok = false;
        }
        if (!ok) continue;
        list.push({ pts, z: z / n, fc });
      }
      list.sort((a, b) => b.z - a.z);
      for (const item of list) {
        const fc = item.fc;
        let nv = fc.n;
        const nl = Math.hypot(nv[0], nv[1], nv[2]) || 1;
        const d = Math.abs((nv[0] * LIGHT[0] + nv[1] * LIGHT[1] + nv[2] * LIGHT[2]) / nl);
        const shade = (fc.side ? 0.55 : 0.66) + 0.42 * d;
        const col = 'rgb(' + Math.round(WOOD[0] * shade) + ',' + Math.round(WOOD[1] * shade) + ',' + Math.round(WOOD[2] * shade) + ')';
        ctx.beginPath();
        ctx.moveTo(item.pts[0][0], item.pts[0][1]);
        for (let i = 1; i < item.pts.length; i++) ctx.lineTo(item.pts[i][0], item.pts[i][1]);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
        ctx.lineWidth = 0.7;
        ctx.strokeStyle = 'rgba(120,88,52,0.55)';
        ctx.stroke();
      }
      // engraved text on the outer face of its plate
      for (const p of scene.parts) {
        if (!p.text || !p.text.length) continue;
        const O = p.O, U = p.U, V = p.V, D = p.dir;
        const at = (q) => [
          O[0] + U[0] * q[0] + V[0] * q[1] - D[0] * 0.25,
          O[1] + U[1] * q[0] + V[1] * q[1] - D[1] * 0.25,
          O[2] + U[2] * q[0] + V[2] * q[1] - D[2] * 0.25
        ];
        ctx.strokeStyle = 'rgba(74,48,24,0.9)';
        ctx.lineWidth = 0.8;
        for (const loop of p.text) {
          if (!loop.length) continue;
          ctx.beginPath();
          for (let i = 0; i < loop.length; i++) {
            const s = proj(at(loop[i]));
            if (i === 0) ctx.moveTo(s[0], s[1]); else ctx.lineTo(s[0], s[1]);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
    }

    function schedule() { if (!pend) pend = requestAnimationFrame(draw); }

    V3.setScene = function (s) {
      scene = s;
      faces = s && s.parts && s.parts.length ? V3.buildFaces(s) : [];
      const b = bounds();
      center = b.c; radius = b.r;
      zoom = 1;
      schedule();
    };
    V3.stats = function () { return { parts: scene ? scene.parts.length : 0, faces: faces.length, radius: Math.round(radius) }; };
    V3.setView = function (y, p, z) { if (y != null) yaw = y; if (p != null) pitch = p; if (z != null) zoom = z; schedule(); };
    V3.resetView = function () { yaw = -0.72; pitch = 0.42; zoom = 1; schedule(); };
    V3.setSpin = function (on) {
      spin = !!on;
      cancelAnimationFrame(spinRaf);
      if (!spin) return;
      const step = () => { if (!spin) return; yaw += 0.014; draw(); spinRaf = requestAnimationFrame(step); };
      spinRaf = requestAnimationFrame(step);
    };
    V3.isSpin = function () { return spin; };
    V3.redraw = schedule;
    V3.drawNow = draw;

    canvas.addEventListener('pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const it = [...pointers.values()];
        pinchStart = Math.hypot(it[0].x - it[1].x, it[0].y - it[1].y);
        zoomStart = zoom;
      }
    });
    canvas.addEventListener('pointermove', e => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY };
      if (pointers.size >= 2) {
        pointers.set(e.pointerId, cur);
        const it = [...pointers.values()];
        const d = Math.hypot(it[0].x - it[1].x, it[0].y - it[1].y);
        if (pinchStart > 4) zoom = Math.max(0.35, Math.min(4, zoomStart * d / pinchStart));
        schedule();
        return;
      }
      pointers.set(e.pointerId, cur);
      yaw += (cur.x - prev.x) * 0.010;
      pitch = Math.max(-1.35, Math.min(1.35, pitch + (cur.y - prev.y) * 0.010));
      schedule();
    });
    const up = e => { pointers.delete(e.pointerId); pinchStart = 0; };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      zoom = Math.max(0.35, Math.min(4, zoom * Math.exp(-e.deltaY * 0.0016)));
      schedule();
    }, { passive: false });
    window.addEventListener('resize', schedule);
    return V3;
  };

  window.View3D = V3;
})();
