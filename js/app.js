/* app.js - UI controller. Sections: box, hinge, nesting. */
(function () {
  const $ = id => document.getElementById(id);
  const num = id => parseFloat($(id).value) || 0;

  const FACE_LABELS = {
    top: 'الغطاء (أعلى)', bottom: 'القاع', front: 'الأمامي', back: 'الخلفي',
    left: 'الشمال', right: 'اليمين', lidTop: 'الغطاء المنفصل', lidSlide: 'الغطاء المنزلق',
  };

  // ---------- BOX SECTION ----------
  function boxInputs() {
    return {
      type: $('boxType').value,
      L: num('inL'), W: num('inW'), H: num('inH'),
      t: num('inT'), kerf: num('inKerf'),
      lidDepth: num('inLidDepth'), gap: num('inGap'),
      text: $('inText').value.trim(),
      font: $('inFont').value,
      textSize: num('inTextSize'),
      textMode: $('inTextMode').value,
      sheetOn: $('sheetOn').checked,
      sheetW: num('sheetW'), sheetH: num('sheetH'),
      spacing: num('inSpacing'),
    };
  }

  function renderFaceChecks() {
    const type = window.BoxTypes[$('boxType').value];
    const box = $('faceChecks');
    box.innerHTML = '';
    for (const f of type.faces) {
      const id = 'face_' + f;
      const lab = document.createElement('label');
      lab.className = 'chip';
      lab.innerHTML = '<input type="checkbox" id="' + id + '" value="' + f + '"' + (f === type.faces[0] ? ' checked' : '') + '> ' + (FACE_LABELS[f] || f);
      box.appendChild(lab);
    }
    $('inLidDepthRow').style.display = $('boxType').value === 'lid' ? '' : 'none';
    $('inGapRow').style.display = $('boxType').value === 'slide' ? '' : 'none';
  }

  async function buildBoxItems(o) {
    const panels = window.BoxTypes[o.type].build(o);
    // optional text per face
    let textShape = null;
    if (o.text && o.textSize > 0) {
      textShape = await window.TextKit.shape(o.text, o.font, o.textSize);
    }
    const chosen = Array.from(document.querySelectorAll('#faceChecks input:checked')).map(c => c.value);
    const parts = [];
    for (const p of panels) {
      const cut = { loops: p.loops.concat(p.slots || []), layer: 'cut', panel: p };
      const items = [cut];
      if (textShape && chosen.includes(p.key)) {
        const tx = (p.w - textShape.w) / 2, ty = (p.h - textShape.h) / 2;
        const loops = textShape.loops.map(l => l.map(q => [q[0] + tx, q[1] + ty]));
        items.push({ loops, layer: o.textMode === 'cut' ? 'cut' : 'engrave', panel: p });
      }
      parts.push({ panel: p, items });
    }
    // layout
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
        placed.push({ part: parts[i], x: 0, y: 0 }); // fallback below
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
    // apply placements (shift loops so panel local coords land at x,y)
    const items = [];
    for (const pl of placed) {
      const b = window.BoxGeo.bbox(pl.part.items.map(it => ({ pts: it.loops.flat() })));
      const ox = pl.x - b.x0, oy = pl.y - b.y0;
      for (const it of pl.part.items) {
        items.push({ loops: it.loops.map(l => l.map(q => [q[0] + ox, q[1] + oy])), layer: it.layer });
      }
    }
    return { items, panels: parts.map(p => p.panel), sheet: o.sheetOn ? { w: o.sheetW, h: o.sheetH } : null };
  }

  let lastBox = null;
  async function previewBox() {
    const o = boxInputs();
    if (o.L <= 0 || o.W <= 0 || o.t <= 0) { alert('دخل الأبعاد وسماكة الخامة الأول'); return; }
    if (o.text && o.textSize > 0) $('previewBoxBtn').disabled = true;
    const r = await buildBoxItems(o);
    lastBox = r;
    const svg = window.ExportKit.svg(r.items, { sheet: r.sheet, pad: 5 });
    $('preview').innerHTML = svg;
    $('partsList').innerHTML = r.panels.map(p => '<span class="partchip">' + p.name + ' (' + Math.round(p.w) + '×' + Math.round(p.h) + ')</span>').join(' ');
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
    $('boxType').value = d.type; renderFaceChecks();
    $('inL').value = d.L; $('inW').value = d.W; $('inH').value = d.H;
    $('inT').value = d.t; $('inKerf').value = d.kerf;
    $('inLidDepth').value = d.lidDepth; $('inGap').value = d.gap;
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

  let lastNest = null;
  async function runNesting() {
    const sheet = { w: num('nsSheetW'), h: num('nsSheetH') };
    if (sheet.w <= 0 || sheet.h <= 0) { alert('دخل مقاس اللوح'); return; }
    const angles = Array.from(document.querySelectorAll('.angchk:checked')).map(c => parseInt(c.value));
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
    if (!pieces.length) { alert('ضيف قطع أو كلمات الأول'); return; }
    const res = window.Nesting.pack(pieces, sheet, { spacing: num('nsSpacing'), margin: num('nsMargin'), angles });
    const items = [];
    let used = 0;
    for (const sheetN of res.sheets) {
      for (const pl of sheetN) {
        const src = pieces.find(p => pl.id === p.id);
        let loops;
        if (src.kind === 'text') loops = src.shape.loops.map(l => l.map(q => [q[0], q[1]]));
        else loops = [[[0, 0], [pl.w, 0], [pl.w, pl.h], [0, pl.h]]];
        used += pl.w * pl.h;
        const rad = (pl.angle || 0) * Math.PI / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad);
        // rotate around own bbox center, then translate to bounding rect origin at (pl.x, pl.y)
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
  }
  function exportNest(kind) {
    if (!lastNest) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'svg') window.ExportKit.download('nest-' + stamp + '.svg', window.ExportKit.svg(lastNest.items, { pad: 2 }), 'image/svg+xml');
    else window.ExportKit.download('nest-' + stamp + '.dxf', window.ExportKit.dxf(lastNest.items), 'application/dxf');
  }

  // ---------- INIT ----------
  function switchSection(name) {
    document.querySelectorAll('.section').forEach(s => s.style.display = 'none');
    $('sec-' + name).style.display = '';
    document.querySelectorAll('.tabbtn').forEach(b => b.classList.toggle('active', b.dataset.sec === name));
    $('preview').innerHTML = ''; $('partsList').innerHTML = '';
    lastBox = lastHinge = lastNest = null;
  }

  window.addEventListener('DOMContentLoaded', () => {
    renderFaceChecks();
    refreshPresets();
    addPieceRow(200, 100, 2); addPieceRow(100, 80, 4);
    addTextRow('ورشة زيدان', 25, 1);
    $('boxType').onchange = renderFaceChecks;
    $('previewBoxBtn').onclick = () => previewBox().catch(e => alert('حصلت مشكلة: ' + e.message));
    $('exportBoxSvg').onclick = () => exportBox('svg');
    $('exportBoxDxf').onclick = () => exportBox('dxf');
    $('presetSave').onclick = presetSave;
    $('presetLoad').onclick = presetLoad;
    $('presetDelete').onclick = presetDelete;
    $('previewHingeBtn').onclick = previewHinge;
    $('exportHingeSvg').onclick = () => exportHinge('svg');
    $('exportHingeDxf').onclick = () => exportHinge('dxf');
    $('addPiece').onclick = () => addPieceRow();
    $('addTextRow').onclick = () => addTextRow();
    $('runNest').onclick = () => runNesting().catch(e => alert('حصلت مشكلة: ' + e.message));
    $('exportNestSvg').onclick = () => exportNest('svg');
    $('exportNestDxf').onclick = () => exportNest('dxf');
    document.querySelectorAll('.tabbtn').forEach(b => b.onclick = () => switchSection(b.dataset.sec));
    // warm up HarfBuzz in background
    window.TextKit.ready().then(() => window.TextKit.getFont('amiri')).catch(() => {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (location.search.indexOf('selftest') >= 0) {
      (async () => {
        const out = [];
        try {
          if (location.search.indexOf('withtext') >= 0) { document.getElementById('inText').value = 'ورشة زيدان'; }
          await previewBox(); out.push('box:' + (lastBox ? lastBox.items.length : 0));
          const svg1 = window.ExportKit.svg(lastBox.items, { pad: 2 });
          const dxf1 = window.ExportKit.dxf(lastBox.items);
          out.push('svg:' + svg1.length, 'dxf:' + dxf1.length);
          previewHinge(); out.push('hinge:' + (lastHinge ? 'ok' : 'no'));
          await runNesting(); out.push('nest:' + (lastNest ? lastNest.items.length : 0));
          document.title = 'SELFTEST-OK ' + out.join(' ');
        } catch (e) { document.title = 'SELFTEST-FAIL ' + e.message; }
      })();
    }
  });
})();
