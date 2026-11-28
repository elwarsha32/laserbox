#!/usr/bin/env python3
"""Build a single-file standalone HTML (works from file:// double-click)."""
import base64, json, re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent

def b64(p): return base64.b64encode((root / p).read_bytes()).decode()

embedded = {
    'vendor/hb.wasm': b64('vendor/hb.wasm'),
    'fonts/Amiri.ttf': b64('fonts/Amiri.ttf'),
    'fonts/Cairo.ttf': b64('fonts/Cairo.ttf'),
}
html = (root / 'index.html').read_text()

# inline css
css = (root / 'css/style.css').read_text()
html = html.replace('<link rel="stylesheet" href="css/style.css">', '<style>\n' + css + '\n</style>')

# inline scripts (all but hb.js loader stays external-file-based? no: inline everything)
def inline(m):
    src = m.group(1)
    code = (root / src).read_text()
    return '<script>\n' + code + '\n</script>'
html = re.sub(r'<script src="([^"]+)"></script>', inline, html)

# inject embedded assets before everything
inject = '<script>window.EMBEDDED_ASSETS = ' + json.dumps(embedded) + ';</script>'
html = html.replace('<script>\nvar createHarfBuzz', inject + '\n<script>\nvar createHarfBuzz', 1)

# drop manifest/sw references (useless on file://)
html = html.replace('<link rel="manifest" href="manifest.webmanifest">\n', '')

out = root / 'dist' / 'laserbox-standalone.html'
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print(out, len(html) // 1024, 'KB')
