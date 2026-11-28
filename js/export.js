/* export.js - SVG and DXF writers. Global: ExportKit
   items: [{loops: [[[x,y]..]..], layer: 'cut'|'engrave'}]  (mm, y-down) */
(function () {
  const E = {};
  const r3 = v => Math.round(v * 1000) / 1000;

  E.bbox = function (items) {
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18;
    for (const it of items) for (const l of it.loops) for (const p of l) {
      if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1];
    }
    if (x0 > x1) { x0 = y0 = 0; x1 = y1 = 1; }
    return { x0, y0, x1, y1 };
  };

  const COLORS = { cut: '#ff0000', engrave: '#0000ff', mark: '#00aa00' };

  E.svg = function (items, opts) {
    opts = opts || {};
    const b = E.bbox(items);
    const pad = opts.pad != null ? opts.pad : 5;
    const w = b.x1 - b.x0 + 2 * pad, h = b.y1 - b.y0 + 2 * pad;
    let s = '<?xml version="1.0" encoding="UTF-8"?>\n';
    s += '<svg xmlns="http://www.w3.org/2000/svg" width="' + r3(w) + 'mm" height="' + r3(h) + 'mm" viewBox="0 0 ' + r3(w) + ' ' + r3(h) + '">\n';
    if (opts.sheet) {
      s += '<rect x="' + r3(pad) + '" y="' + r3(pad) + '" width="' + r3(opts.sheet.w) + '" height="' + r3(opts.sheet.h) + '" fill="none" stroke="#999999" stroke-width="0.2" stroke-dasharray="3 2"/>\n';
    }
    let idn = 1;
    for (const it of items) {
      let d = '';
      for (const l of it.loops) {
        d += 'M' + r3(l[0][0] - b.x0 + pad) + ' ' + r3(l[0][1] - b.y0 + pad);
        for (let i = 1; i < l.length; i++) d += 'L' + r3(l[i][0] - b.x0 + pad) + ' ' + r3(l[i][1] - b.y0 + pad);
        if (!it.open) d += 'Z';
      }
      const col = COLORS[it.layer] || COLORS.cut;
      s += '<path id="' + (it.id ? it.id + '-' + (idn++) : 'item' + (idn++)) + '" d="' + d + '" fill="' + (it.layer === 'engrave' ? col : 'none') + '" fill-opacity="0.25" stroke="' + col + '" stroke-width="0.1"/>\n';
    }
    s += '</svg>\n';
    return s;
  };

  // Minimal AutoCAD 2000 DXF, LWPOLYLINE on layers CUT / ENGRAVE / MARK. Y flipped (DXF y-up).
  E.dxf = function (items) {
    const b = E.bbox(items);
    const L = [];
    const push = (...a) => { for (const v of a) L.push(String(v)); };
    push(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1015', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC');
    push(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 3);
    push(0, 'LAYER', 2, 'CUT', 70, 0, 62, 1, 6, 'CONTINUOUS');
    push(0, 'LAYER', 2, 'ENGRAVE', 70, 0, 62, 5, 6, 'CONTINUOUS');
    push(0, 'LAYER', 2, 'MARK', 70, 0, 62, 3, 6, 'CONTINUOUS');
    push(0, 'ENDTAB', 0, 'ENDSEC');
    push(0, 'SECTION', 2, 'ENTITIES');
    const layerName = { cut: 'CUT', engrave: 'ENGRAVE', mark: 'MARK' };
    for (const it of items) {
      for (const l of it.loops) {
        if (l.length < 2) continue;
        push(0, 'LWPOLYLINE', 100, 'AcDbEntity', 8, layerName[it.layer] || 'CUT', 100, 'AcDbPolyline', 90, l.length, 70, it.open ? 0 : 1);
        for (const p of l) push(10, r3(p[0] - b.x0), 20, r3(-(p[1] - b.y0)));
      }
    }
    push(0, 'ENDSEC', 0, 'EOF');
    return L.join('\n') + '\n';
  };

  E.download = function (filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  window.ExportKit = E;
})();
