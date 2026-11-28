/* app.js - UI controller. Sections: box, hinge, nesting. */
(function () {
  const $ = id => document.getElementById(id);
  const num = id => parseFloat($(id).value) || 0;

  const FACE_LABELS = {
    top: 'الغطاء (أعلى)', bottom: 'القاع', front: 'الأمامي', back: 'الخلفي',
    left: 'الشمال', right: 'اليمين', lidTop: 'الغطاء المنفصل', lidSlide: 'الغطاء المنزلق',
    lid: 'الغطاء', tFront: 'واجهة الدرج', base: 'القاعدة',
    p1: 'وجه أمامي', p2: 'وجه خلفي', p3: 'وجه شمال', p4: 'وجه يمين',
  };

  let view3d = null, viewMode = 'flat';

  // ---------- BOX SECTION ----------
  function boxInputs() {
    return {
      type: $('boxType').value,
      L: num('inL'), W: num('inW'), H: num('inH'),
      t: num('inT'), kerf: num('inKerf'),
      tabW: num('inTabW'), tabN: num('inTabN'),
      lidDepth: num('inLidDepth'), gap: num('inGap'),
      hinge: num('inHinge'), dividers: num('inDividers'), dividersW: num('inDividersW'), wall: num('inWall'),
      inside: $('inInside').checked,
      text: $('inText').value.trim(),
      font: $('inFont').value,
      textSize: num('inTextSize'),
      textMode: $('inTextMode').value,
      sheetOn: $('sheetOn').checked,
      sheetW: num('sheetW'), sheetH: num('sheetH'),
      spacing: num('inSpacing'),
    };
  }

  function fillTypeSelect() {
    const sel = $('boxType');
    sel.innerHTML = '';
    for (const [k, t] of Object.entries(window.BoxTypes)) {
      if (k[0] === '_') continue;
      const op = document.createElement('option');
      op.value = k; op.textContent = t.label;
      sel.appendChild(op);
    }
    if (!sel.value) sel.value = 'closed';
  }

  function renderFaceChecks() {
    const type = window.BoxTypes[$('boxType').value];
    const ui = type.ui || {};
    const box = $('faceChecks');
    box.innerHTML = '';
    for (const f of type.faces) {
      const lab = document.createElement('label');
      lab.className = 'chip';
      lab.innerHTML = '<input type="checkbox" id="face_' + f + '" value="' + f + '"' + (f === type.faces[0] ? ' checked' : '') + '> ' + (FACE_LABELS[f] || f);
      box.appendChild(lab);
    }
    $('inLidDepthRow').style.display = ui.lidDepth ? '' : 'none';
    $('inGapRow').style.display = ui.gap ? '' : 'none';
    $('inHingeRow').style.display = ui.hinge ? '' : 'none';
    $('inDivRow').style.display = ui.dividers ? '' : 'none';
    $('inDivWRow').style.display = ui.dividersW ? '' : 'none';
    $('inWallRow').style.display = ui.wall ? '' : 'none';
  }

  function panelBox(p) {
    if (p.textBox) return p.textBox;
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const l of p.loops) for (const q of l) {
      if (q[0] < x0) x0 = q[0]; if (q[1] < y0) y0 = q[1];
      if (q[0] > x1) x1 = q[0]; if (q[1] > y1) y1 = q[1];
    }
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  }

  function buildScene(type, o, textByPanel) {
    let parts = [];
    try { parts = type.assemble ? (type.assemble(o) || []) : []; } catch (e) { parts = []; }
    for (const k in textByPanel) {
      const cands = parts.filter(p => p.key === k);
      if (!cands.length) continue;
      const host = cands.find(p => p.textHost) || cands[0];
      const s = host.textSign || 1;
      host.text = textByPanel[k].map(l => l.map(q => [q[0], q[1] * s]));
    }
    return { parts };
  }

  const INSIDE_OK = ['closed', 'open', 'lid', 'slide', 'drawer', 'hinged', 'jewelry', 'tray'];
  function toOutside(o) {
    if (!o.inside || INSIDE_OK.indexOf(o.type) < 0) return o;
    const r = Object.assign({}, o);
    r.L = o.L + 2 * o.t; r.W = o.W + 2 * o.t;
    r.H = o.H + (o.type === 'closed' ? 2 : 1) * o.t;
    return r;
  }

  async function buildBoxItems(o) {
    o = toOutside(o);
    const type = window.BoxTypes[o.type];
    const panels = type.build(o);
    let textShape = null;
    if (o.text && o.textSize > 0) textShape = await window.TextKit.shape(o.text, o.font, o.textSize);
    const chosen = Array.from(document.querySelectorAll('#faceChecks input:checked')).map(c => c.value);
    const textByPanel = {};
    const parts = [];
    for (const p of panels) {
      const cut = { loops: p.loops.concat(p.slots || []), layer: 'cut', panel: p };
      const items = [cut];
      if (p.lines && p.lines.length) items.push({ loops: p.lines, layer: 'cut', open: true, panel: p });
      if (textShape && chosen.includes(p.key)) {
        const bx = panelBox(p);
        const tx = bx.x + (bx.w - textShape.w) / 2, ty = bx.y + (bx.h - textShape.h) / 2;
        const loops = textShape.loops.map(l => l.map(q => [q[0] + tx, q[1] + ty]));
        items.push({ loops, layer: o.textMode === 'cut' ? 'cut' : 'engrave', panel: p });
        textByPanel[p.key] = loops;
      }
      parts.push({ panel: p, items });
    }
    const placed = [];
    if (o.sheetOn && o.sheetW > 0 && o.sheetH > 0) {
      const pieces = parts.map((pt, i) => {
        const b = window.BoxGeo.bbox(pt.items.map(it => ({ pts: it.loops.flat() })));
        return { id: 'p' + i, w: Math.max(1, b.w), h: Math.max(1, b.h), qty: 1 };
      });
      const res = window.Nesting.pack(pieces, { w: o.sheetW, h: o.sheetH }, { spacing: o.spacing, margin: 5, angles: [0, 90] });
      for (const pl of res.sheets[0] || []) {
        const i = parseInt(pl.uid.split('#')[0].slice(1));
        placed.push({ part: parts[i], x: pl.x, y: pl.y });
      }
      for (const u of res.unplaced) {
        const i = parseInt(u.id.split('#')[0].slice(1));
        placed.push({ part: parts[i], x: 0, y: 0 });
      }
      window._lastUnplaced = res.unplaced.length;
    } else {
      let x = 10, y = 10, rowH = 0;
      const maxX = 2000;
      for (const pt of parts) {
        const b = window.BoxGeo.bbox(pt.items.map(it => ({ pts: it.loops.flat() })));
        if (x + b.w > maxX) { x = 10; y += rowH + o.spacing + 5; rowH = 0; }
        placed.push({ part: pt, x, y });
        x += b.w + o.spacing + 5; rowH = Math.max(rowH, b.h);
      }
      window._lastUnplaced = 0;
    }
    const items = [];
    for (const pl of placed) {
      const b = window.BoxGeo.bbox(pl.part.items.map(it => ({ pts: it.loops.flat() })));
      const ox = pl.x - b.x0, oy = pl.y - b.y0;
      for (const it of pl.part.items) {
        items.push({ loops: it.loops.map(l => l.map(q => [q[0] + ox, q[1] + oy])), layer: it.layer, open: it.open, id: pl.part.panel.key });
      }
    }
    return {
      items,
      panels: parts.map(p => p.panel),
      sheet: o.sheetOn ? { w: o.sheetW, h: o.sheetH } : null,
      scene: buildScene(type, o, textByPanel)
    };
  }

  let lastBox = null;

  function showView(mode) {
    viewMode = mode;
    const flat = $('preview'), c = $('c3d');
    flat.style.display = mode === 'flat' ? '' : 'none';
    c.style.display = mode === '3d' ? '' : 'none';
    document.querySelectorAll('.vbtn').forEach(b => b.classList.toggle('active', b.dataset.view === mode));
    if (mode === '3d' && lastBox && lastBox.scene.parts.length) {
      if (!view3d) view3d = window.View3D.create(c);
      view3d.setScene(lastBox.scene);
      view3d.drawNow();
    } else if (mode === 'flat' && lastBox) {
      $('preview').innerHTML = window.ExportKit.svg(lastBox.items, { sheet: lastBox.sheet, pad: 5 });
    }
  }

  async function previewBox() {
    const o = boxInputs();
    if (o.L <= 0 || o.W <= 0 || o.t <= 0) { alert('دخل الأبعاد وسماكة الخامة الأول'); return; }
    $('previewBoxBtn').disabled = true;
    const r = await buildBoxItems(o);
    lastBox = r;
    $('partsList').innerHTML = r.panels.map(p => '<span class="partchip">' + p.name + ' (' + Math.round(p.w) + '×' + Math.round(p.h) + ')</span>').join(' ') +
      '<span class="partchip">قطع: ' + r.panels.length + '</span>';
    $('preview').innerHTML = window.ExportKit.svg(r.items, { sheet: r.sheet, pad: 5 });
    if (view3d) view3d.setScene(r.scene);
    showView(viewMode);
    $('previewBoxBtn').disabled = false;
    if (window._lastUnplaced) alert('في ' + window._lastUnplaced + ' قطعة مالهاش مكان على اللوح — كبّر اللوح أو صغّر المقاسات');
  }

  function exportBox(kind) {
    if (!lastBox) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'svg') window.ExportKit.download('box-' + stamp + '.svg', window.ExportKit.svg(lastBox.items, { pad: 2 }), 'image/svg+xml');
    else window.ExportKit.download('box-' + stamp + '.dxf', window.ExportKit.dxf(lastBox.items), 'application/dxf');
  }

  // ---------- PRESETS ----------
  function refreshPresets() {
    const sel = $('presetList');
    sel.innerHTML = '<option value="">— المحفوظات —</option>';
    for (const n of window.Presets.list()) {
      const op = document.createElement('option'); op.value = n; op.textContent = n; sel.appendChild(op);
    }
  }
  function presetSave() {
    const name = prompt('اسم الحفظة:');
    if (!name) return;
    window.Presets.save(name, boxInputs());
    refreshPresets();
  }
  function presetLoad() {
    const n = $('presetList').value;
    if (!n) return;
    const d = window.Presets.load(n);
    if (!d) return;
    if (window.BoxTypes[d.type]) $('boxType').value = d.type;
    renderFaceChecks();
    $('inL').value = d.L; $('inW').value = d.W; $('inH').value = d.H;
    $('inT').value = d.t; $('inKerf').value = d.kerf;
    $('inTabW').value = d.tabW || 0; $('inTabN').value = d.tabN || 0;
    $('inLidDepth').value = d.lidDepth; $('inGap').value = d.gap;
    if (d.hinge != null) $('inHinge').value = d.hinge;
    if (d.dividers != null) $('inDividers').value = d.dividers;
    if (d.wall != null) $('inWall').value = d.wall;
    if (d.dividersW != null) $('inDividersW').value = d.dividersW;
    $('inInside').checked = !!d.inside;
    $('inText').value = d.text; $('inFont').value = d.font;
    $('inTextSize').value = d.textSize; $('inTextMode').value = d.textMode;
    $('sheetOn').checked = d.sheetOn; $('sheetW').value = d.sheetW; $('sheetH').value = d.sheetH;
    $('inSpacing').value = d.spacing;
  }
  function presetDelete() {
    const n = $('presetList').value;
    if (n && confirm('تمسح "' + n + '"؟')) { window.Presets.remove(n); refreshPresets(); }
  }

  // ---------- LIVING HINGE ----------
  let lastHinge = null;
  function previewHinge() {
    const o = { w: num('hgW'), h: num('hgH'), slot: num('hgSlot'), link: num('hgLink'), pitchX: num('hgPitch') };
    if (o.w <= 0 || o.h <= 0) { alert('دخل أبعاد المساحة'); return; }
    const lines = window.LivingHinge.generate(o);
    const items = [{ loops: lines, layer: 'cut', open: true }];
    if ($('hgFrame').checked) items.push({ loops: [[[0, 0], [o.w, 0], [o.w, o.h], [0, o.h]]], layer: 'cut' });
    lastHinge = items;
    $('preview').innerHTML = window.ExportKit.svg(items, { pad: 5 });
    $('partsList').innerHTML = '<span class="partchip">خطوط قص: ' + lines.length + '</span>';
    showView('flat');
  }
  function exportHinge(kind) {
    if (!lastHinge) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'svg') window.ExportKit.download('hinge-' + stamp + '.svg', window.ExportKit.svg(lastHinge, { pad: 2 }), 'image/svg+xml');
    else window.ExportKit.download('hinge-' + stamp + '.dxf', window.ExportKit.dxf(lastHinge), 'application/dxf');
  }

  // ---------- NESTING ----------
  function addPieceRow(w, h, qty) {
    const row = document.createElement('div');
    row.className = 'nestrow';
    row.innerHTML = '<input type="number" placeholder="طول" value="' + (w || '') + '"> × <input type="number" placeholder="عرض" value="' + (h || '') + '"> × <input type="number" placeholder="عدد" value="' + (qty || 1) + '" min="1"> <button class="delbtn">✕</button>';
    row.querySelector('.delbtn').onclick = () => row.remove();
    $('pieceRows').appendChild(row);
  }
  function addTextRow(txt, size, qty) {
    const row = document.createElement('div');
    row.className = 'nesttextrow';
    row.innerHTML = '<input type="text" placeholder="الكلمة" value="' + (txt || '') + '" dir="rtl"> <input type="number" placeholder="مقاس" value="' + (size || 20) + '"> × <input type="number" placeholder="عدد" value="' + (qty || 1) + '" min="1"> <button class="delbtn">✕</button>';
    row.querySelector('.delbtn').onclick = () => row.remove();
    $('textRows').appendChild(row);
  }

  const imported = [];
  function rotPlace(ls, pl, layer, items) {
    const rad = (pl.angle || 0) * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad), cx = pl.w / 2, cy = pl.h / 2;
    const rot = ls.map(l => ({ open: l.open, pts: l.pts.map(q => { const dx = q[0] - cx, dy = q[1] - cy; return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos]; }) }));
    const bb = window.ExportKit.bbox([{ loops: rot.map(l => l.pts) }]);
    rot.forEach(l => items.push({ loops: [l.pts.map(q => [q[0] - bb.x0 + pl.x, q[1] - bb.y0 + pl.y])], layer: layer, open: l.open }));
  }
  async function importFiles(files) {
    for (const f of files) {
      try {
        const im = window.Importer.parse(await f.text(), f.name);
        imported.push(im);
        const row = document.createElement('div');
        row.className = 'improw nestrow';
        row.innerHTML = '<span dir="ltr">' + f.name.replace(/[<>&]/g, '') + ' (' + im.w.toFixed(1) + '×' + im.h.toFixed(1) + ' مم)</span> <small class="hint">' + im.unitNote + (im.warnings.length ? ' ⚠ ' + im.warnings.join('، ') : '') + '</small> × <input class="impq" type="number" value="1" min="0"> <select class="impl"><option value="cut">قص</option><option value="engrave">نقش</option></select> <button class="delbtn">✕</button>';
        row.querySelector('.delbtn').onclick = () => { const k = Array.from($('impRows').children).indexOf(row); imported.splice(k, 1); row.remove(); };
        $('impRows').appendChild(row);
      } catch (e) { alert('مقدرتش أقرا ' + f.name + ': ' + e.message); }
    }
    $('impFile').value = '';
  }

  let lastNest = null;
  async function runNesting() {
    const sheet = { w: num('nsSheetW'), h: num('nsSheetH') };
    if (sheet.w <= 0 || sheet.h <= 0) { alert('دخل مقاس اللوح'); return; }
    let angles = Array.from(document.querySelectorAll('.angchk:checked')).map(c => parseFloat(c.value));
    ($('nsAngCustom').value || '').split(/[,،\s]+/).forEach(s => { const v = parseFloat(s); if (!isNaN(v)) angles.push(v); });
    const stp = parseFloat($('nsAngStep').value);
    if (stp > 0) for (let v = 0; v < 360; v += stp) angles.push(v);
    angles = Array.from(new Set(angles.map(v => ((v % 360) + 360) % 360)));
    if (!angles.length) angles = [0];
    const pieces = [];
    document.querySelectorAll('#pieceRows .nestrow').forEach((r, i) => {
      const inp = r.querySelectorAll('input');
      const w = parseFloat(inp[0].value), h = parseFloat(inp[1].value), q = parseInt(inp[2].value) || 1;
      if (w > 0 && h > 0) pieces.push({ id: 'rect' + i, w, h, qty: q, kind: 'rect' });
    });
    const textJobs = [];
    document.querySelectorAll('#textRows .nesttextrow').forEach((r, i) => {
      const inp = r.querySelectorAll('input');
      const txt = inp[0].value.trim(), sz = parseFloat(inp[1].value), q = parseInt(inp[2].value) || 1;
      if (txt && sz > 0) textJobs.push({ id: 'text' + i, txt, sz, qty: q });
    });
    for (const tj of textJobs) {
      const sh = await window.TextKit.shape(tj.txt, $('nsFont').value, tj.sz);
      pieces.push({ id: tj.id, w: Math.max(1, sh.w), h: Math.max(1, sh.h), qty: tj.qty, kind: 'text', shape: sh });
    }
    imported.forEach((im, i) => {
      const row = document.querySelectorAll('#impRows .improw')[i]; if (!row) return;
      const q = parseInt(row.querySelector('.impq').value) || 0;
      if (q > 0) pieces.push({ id: 'imp' + i, w: Math.max(0.1, im.w), h: Math.max(0.1, im.h), qty: q, kind: 'imp', imp: im, pts: [].concat(...im.loops.map(l => l.pts)), layer: row.querySelector('.impl').value });
    });
    if (!pieces.length) { alert('ضيف قطع أو كلمات أو ملف الأول'); return; }
    const res = window.Nesting.pack(pieces, sheet, { spacing: num('nsSpacing'), margin: num('nsMargin'), angles });
    const items = [];
    let used = 0;
    for (const sheetN of res.sheets) {
      for (const pl of sheetN) {
        const src = pieces.find(p => pl.id === p.id);
        let loops;
        if (src.kind === 'imp') { rotPlace(src.imp.loops, pl, src.layer, items); used += pl.w * pl.h; continue; }
        if (src.kind === 'text') loops = src.shape.loops.map(l => l.map(q => [q[0], q[1]]));
        else loops = [[[0, 0], [pl.w, 0], [pl.w, pl.h], [0, pl.h]]];
        used += pl.w * pl.h;
        const rad = (pl.angle || 0) * Math.PI / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad);
        const cx = pl.w / 2, cy = pl.h / 2;
        const rot = loops.map(l => l.map(q => {
          const dx = q[0] - cx, dy = q[1] - cy;
          return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
        }));
        const bb = window.ExportKit.bbox([{ loops: rot }]);
        items.push({ loops: rot.map(l => l.map(q => [q[0] - bb.x0 + pl.x, q[1] - bb.y0 + pl.y])), layer: src.kind === 'text' ? 'engrave' : 'cut' });
      }
    }
    lastNest = { items, sheet };
    $('preview').innerHTML = window.ExportKit.svg(items, { sheet, pad: 5 });
    const eff = (100 * used / (sheet.w * sheet.h)).toFixed(1);
    $('partsList').innerHTML = '<span class="partchip">ألواح: ' + res.sheets.length + '</span> <span class="partchip">استغلال: ' + eff + '%</span>' +
      (res.unplaced.length ? ' <span class="partchip warn">مفيش مكان لـ ' + res.unplaced.length + ' قطعة</span>' : '');
    showView('flat');
  }
  function exportNest(kind) {
    if (!lastNest) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'svg') window.ExportKit.download('nest-' + stamp + '.svg', window.ExportKit.svg(lastNest.items, { pad: 2 }), 'image/svg+xml');
    else window.ExportKit.download('nest-' + stamp + '.dxf', window.ExportKit.dxf(lastNest.items), 'application/dxf');
  }

  // ---------- KERF TEST ----------
  let lastKerf = null;
  async function runKerfTest() {
    const t = num('kfT'), k0 = num('kfFrom'), k1 = num('kfTo'), n = Math.max(2, Math.min(12, Math.round(num('kfN'))));
    if (t <= 0 || k1 < k0) { alert('راجع القيم'); return; }
    const g = window.BoxGeo; g.setTab(0, 3);
    const w = 6 * t + 6, h = 12 + t, items = [];
    const sh = await window.TextKit.shape('0.00', 'cairo', 4);
    for (let i = 0; i < n; i++) {
      const k = k0 + (k1 - k0) * i / (n - 1);
      const label = k.toFixed(2);
      const x = 5, y = 5 + i * (2 * h + t * 2 + 14);
      const male = g.panel(w, h, ['male', 'flat', 'flat', 'flat'], t, k).map(q => [q[0] + x, q[1] + y + t]);
      const fem = g.panel(w, h, ['female', 'flat', 'flat', 'flat'], t, k).map(q => [q[0] + x + w + 12, q[1] + y + t]);
      items.push({ loops: [male], layer: 'cut', id: 'male-' + label }, { loops: [fem], layer: 'cut', id: 'female-' + label });
      const tx = await window.TextKit.shape(label, 'cairo', 4);
      items.push({ loops: tx.loops.map(l => l.map(q => [q[0] + x + 2, q[1] + y + t + h - 8])), layer: 'engrave', id: 'label-' + label });
    }
    g.setTab(0, 0);
    lastKerf = { items };
    $('preview').innerHTML = window.ExportKit.svg(items, { pad: 5 });
    $('partsList').innerHTML = '<span class="partchip">' + n + ' زوج • كيرف ' + k0.toFixed(2) + ' إلى ' + k1.toFixed(2) + '</span>';
    showView('flat');
  }
  function exportKerf(kind) {
    if (!lastKerf) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'svg') window.ExportKit.download('kerf-test-' + stamp + '.svg', window.ExportKit.svg(lastKerf.items, { pad: 2 }), 'image/svg+xml');
    else window.ExportKit.download('kerf-test-' + stamp + '.dxf', window.ExportKit.dxf(lastKerf.items), 'application/dxf');
  }

  // ---------- INIT ----------
  function switchSection(name) {
    document.querySelectorAll('.section').forEach(s => s.style.display = 'none');
    $('sec-' + name).style.display = '';
    document.querySelectorAll('.tabbtn').forEach(b => b.classList.toggle('active', b.dataset.sec === name));
    $('preview').innerHTML = ''; $('partsList').innerHTML = '';
    lastBox = lastHinge = lastNest = lastKerf = null;
    if (view3d) view3d.setScene({ parts: [] });
    showView('flat');
  }

  window.addEventListener('DOMContentLoaded', () => {
    fillTypeSelect();
    renderFaceChecks();
    refreshPresets();
    addPieceRow(200, 100, 2); addPieceRow(100, 80, 4);
    addTextRow('ورشة زيدان', 25, 1);
    $('boxType').onchange = renderFaceChecks;
    $('previewBoxBtn').onclick = () => previewBox().catch(e => alert('حصلت مشكلة: ' + e.message));
    $('exportBoxSvg').onclick = () => exportBox('svg');
    $('exportBoxDxf').onclick = () => exportBox('dxf');
    document.querySelectorAll('.vbtn').forEach(b => {
      if (b.dataset.view) b.onclick = () => showView(b.dataset.view);
    });
    $('spinBtn').onclick = () => {
      if (!view3d) view3d = window.View3D.create($('c3d'));
      view3d.setSpin(!view3d.isSpin());
      $('spinBtn').classList.toggle('active', view3d.isSpin());
    };
    $('resetView').onclick = () => { if (view3d) view3d.resetView(); };
    $('inMaterial').onchange = () => { const v = $('inMaterial').value; if (v) { const [t, k] = v.split(','); $('inT').value = t; $('inKerf').value = k; } };
    $('runKerf').onclick = () => runKerfTest().catch(e => alert('حصلت مشكلة: ' + e.message));
    $('exportKerfSvg').onclick = () => exportKerf('svg');
    $('exportKerfDxf').onclick = () => exportKerf('dxf');
    $('presetSave').onclick = presetSave;
    $('presetLoad').onclick = presetLoad;
    $('presetDelete').onclick = presetDelete;
    $('previewHingeBtn').onclick = previewHinge;
    $('exportHingeSvg').onclick = () => exportHinge('svg');
    $('exportHingeDxf').onclick = () => exportHinge('dxf');
    $('impFile').onchange = () => importFiles(Array.from($('impFile').files));
    $('addPiece').onclick = () => addPieceRow();
    $('addTextRow').onclick = () => addTextRow();
    $('runNest').onclick = () => runNesting().catch(e => alert('حصلت مشكلة: ' + e.message));
    $('exportNestSvg').onclick = () => exportNest('svg');
    $('exportNestDxf').onclick = () => exportNest('dxf');
    document.querySelectorAll('.tabbtn').forEach(b => b.onclick = () => switchSection(b.dataset.sec));
    window.TextKit.ready().then(() => window.TextKit.getFont('amiri')).catch(() => {});
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(() => {});
    const mt = /[?&]type=(\w+)/.exec(location.search);
    if (mt && window.BoxTypes[mt[1]]) {
      $('boxType').value = mt[1]; renderFaceChecks();
      if (location.search.indexOf('withtext') >= 0) $('inText').value = 'ورشة زيدان';
      previewBox().then(() => { if (location.search.indexOf('v=3d') >= 0) showView('3d'); });
    }
    if (location.search.indexOf('selftest') >= 0) runSelftest();
  });

  async function runSelftest() {
    const out = [], report = { types: {} };
    try {
      if (location.search.indexOf('withtext') >= 0) $('inText').value = 'ورشة زيدان';
      const keys = Object.keys(window.BoxTypes).filter(k => k[0] !== '_');
      for (const k of keys) {
        $('boxType').value = k;
        renderFaceChecks();
        await previewBox();
        const svg = window.ExportKit.svg(lastBox.items, { pad: 2 });
        const dxf = window.ExportKit.dxf(lastBox.items);
        const faces = window.View3D.buildFaces(lastBox.scene);
        let pts = 0;
        for (const it of lastBox.items) for (const l of it.loops) pts += l.length;
        report.types[k] = { panels: lastBox.panels.length, parts: lastBox.scene.parts.length, faces: faces.length, pts, svg: svg.length, dxf: dxf.length };
        out.push(k + ':' + lastBox.panels.length + '/' + faces.length);
      }
      previewHinge(); out.push('hinge:' + (lastHinge ? 'ok' : 'no'));
      const svgT = '<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 100 50"><path d="M10 10 h30 a10 10 0 0 1 10 10 v20 h-50 z"/><circle cx="70" cy="25" r="10"/></svg>';
      const dxfT = '0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n90\n4\n70\n1\n10\n0\n20\n0\n10\n40\n20\n0\n10\n40\n20\n20\n10\n0\n20\n20\n0\nENDSEC\n0\nEOF\n';
      const evil = '<svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm" viewBox="0 0 10 10" onload="window.__pwn=1"><script>window.__pwn=1</script><image href="x" onerror="window.__pwn=1"/><rect width="10" height="10" transform="rotate(45 5 5)"/></svg>';
      const evilR = window.Importer.parse(evil, 'e.svg'); out.push('evil:' + (window.__pwn ? 'PWNED' : 'safe') + '/' + evilR.w.toFixed(2) + 'x' + evilR.h.toFixed(2) + '/' + evilR.warnings.join('|'));
      const bul = window.Importer.parse('0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n1\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n90\n2\n70\n1\n10\n0\n20\n0\n42\n1\n10\n1\n20\n0\n0\nSPLINE\n0\nENDSEC\n0\nEOF\n', 'b.dxf');
      out.push('dxf:' + bul.w.toFixed(2) + 'x' + bul.h.toFixed(2) + '/' + bul.warnings.join('|'));
      await importFiles([{ name: 't.svg', text: async () => svgT }, { name: 't.dxf', text: async () => dxfT }]);
      $('impRows').querySelectorAll('.impq').forEach(q => q.value = 3);
      $('nsAngCustom').value = '7, 450'; $('nsAngStep').value = '15';
      await runNesting(); out.push('imp:' + imported.length + '/' + imported.map(m => m.w.toFixed(0) + 'x' + m.h.toFixed(0)).join(',') + '/' + lastNest.items.length);
      $('nsAngCustom').value = ''; $('nsAngStep').value = '0';
      await runNesting(); out.push('nest:' + (lastNest ? lastNest.items.length : 0));
      await runKerfTest(); out.push('kerf:' + (lastKerf ? lastKerf.items.length : 0));
      $('inInside').checked = true; $('boxType').value = 'closed'; renderFaceChecks(); await previewBox(); out.push('inside:' + Math.round(lastBox.panels[0].w)); $('inInside').checked = false;
      window.__selftest = report;
      document.title = 'SELFTEST-OK ' + out.join(' ');
    } catch (e) {
      document.title = 'SELFTEST-FAIL ' + e.message;
      window.__selftest = { error: e.message, report };
    }
  }
})();
