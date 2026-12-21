"""Build the preview gallery and its image/source checksum manifest."""
from datetime import datetime, timezone
from pathlib import Path
import hashlib
import html
import json
import struct
import zlib

root = Path(__file__).resolve().parents[1]
folder = root / 'docs/previews'
source_files = []
for directory in ['src', 'public', 'data', 'prisma']:
    source_files.extend(
        p for p in (root / directory).rglob('*')
        if p.is_file() and not {'generated', 'private', '__pycache__'}.intersection(p.parts)
    )
source_files.extend(root / name for name in ['package.json', 'package-lock.json', 'next.config.ts'])
source_digest = hashlib.sha256()
for path in sorted(source_files):
    source_digest.update(path.relative_to(root).as_posix().encode() + b'\0')
    source_digest.update(hashlib.sha256(path.read_bytes()).digest())

def validate_png(content, name):
    """Fail before publishing a truncated or damaged browser capture."""
    if not content.startswith(b'\x89PNG\r\n\x1a\n'):
        raise ValueError(f'Invalid PNG signature: {name}')
    offset = 8
    pixels = False
    while offset + 12 <= len(content):
        size, kind = struct.unpack_from('>I4s', content, offset)
        end = offset + 8 + size
        if end + 4 > len(content):
            break
        if offset == 8 and (kind != b'IHDR' or size != 13):
            raise ValueError(f'Invalid PNG header: {name}')
        if zlib.crc32(content[offset + 4:end]) != struct.unpack_from('>I', content, end)[0]:
            raise ValueError(f'Invalid PNG checksum: {name}')
        pixels |= kind == b'IDAT' and size > 0
        offset = end + 4
        if kind == b'IEND':
            width, height = struct.unpack_from('>II', content, 16)
            if pixels and width and height and not size and offset == len(content):
                return width, height
            break
    raise ValueError(f'Incomplete PNG: {name}')


cards, images = [], []
for path in sorted(folder.glob('*.png')):
    content = path.read_bytes()
    width, height = validate_png(content, path.name)
    label = path.stem.replace('-', ' ').title()
    name = html.escape(path.name, quote=True)
    cards.append(
        f'<a class="card" href="{name}" data-name="{html.escape(label.lower(), quote=True)}">'
        f'<img loading="lazy" src="{name}" alt="{html.escape(label)}" width="{width}" height="{height}">'
        f'<strong>{html.escape(label)}</strong><span>{width} × {height} · Buka ukuran penuh ↗</span></a>'
    )
    images.append({
        'file': path.name, 'width': width, 'height': height,
        'sha256': hashlib.sha256(content).hexdigest(),
        'captured_at': datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat(),
    })
if not images:
    raise ValueError('No browser captures available')
manifest = {
    'generated_at': datetime.now(timezone.utc).isoformat(),
    'app_source_sha256': source_digest.hexdigest(),
    'image_count': len(images), 'images': images,
}
(folder / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', 'utf8')
page = '''<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Galeri UI YONK JAYA</title><style>
*{box-sizing:border-box}body{margin:0;padding:40px;background:#f1effb;color:#191731;font:15px/1.7 system-ui}
header{max-width:1000px;margin:0 auto 32px}h1{font-size:36px;line-height:1.2}p{color:#58536d}
nav{display:flex;flex-wrap:wrap;gap:12px}nav a{display:inline-flex;align-items:center;min-height:44px;padding:10px 20px;background:#5745e8;color:white;border-radius:999px;text-decoration:none}
label{display:block;margin:24px 0 6px;font-weight:600}input{width:100%;min-height:48px;padding:12px 18px;border:1px solid #b8b0d1;border-radius:999px;font:inherit;background:#fff;color:#191731}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:24px;max-width:1400px;margin:auto}
.card{background:#ffffffc9;border:1px solid white;border-radius:20px;overflow:hidden;text-decoration:none;color:inherit;box-shadow:0 12px 28px #3520600b}
.card img{width:100%;height:260px;object-fit:contain;object-position:center;background:#ece8f9}.card strong,.card span{display:block;margin:12px 18px}.card span{font-size:12px;color:#58536d}
[hidden]{display:none!important}a:focus-visible,input:focus-visible{outline:3px solid #6550ea;outline-offset:4px}@media(max-width:600px){body{padding:20px}h1{font-size:28px}}
</style></head><body><header><p>YONK JAYA · A26-CS049 · HANDOFF UI/UX</p>
<h1>Ruang kerja bengkel, dari desktop sampai ponsel.</h1>
<p>Render terbaru aplikasi dengan data simulasi. Halaman utama, autentikasi, nota, modal, cekungan status dan sidebar tersedia untuk dibandingkan. Lebar 320, 390, 834 dan 1440 piksel mencakup ponsel, tablet dan desktop; tema Clear dan Tinted ditampilkan terpisah.</p>
<nav><a href="http://localhost:3000/login">Buka prototipe lokal</a><a href="../UI-UX.md">Spesifikasi UI/UX</a><a href="manifest.json">Manifest gambar</a></nav>
<label for="search">Cari halaman, tema atau ukuran layar</label><input id="search" type="search" placeholder="Contoh: analisis tinted 834" autocomplete="off">
<p id="count" role="status"></p></header><main class="grid">''' + '\n'.join(cards) + '''</main>
<script>
const search = document.getElementById('search');
const cards = [...document.querySelectorAll('.card')];
function filter() {
  const terms = search.value.toLowerCase().trim().split(/\\s+/);
  let visible = 0;
  for (const card of cards) {
    card.hidden = !terms.every(term => card.dataset.name.includes(term));
    if (!card.hidden) visible++;
  }
  document.getElementById('count').textContent = `${visible} dari ${cards.length} gambar ditampilkan.`;
}
search.addEventListener('input', filter);
filter();
</script></body></html>
'''
(folder / 'index.html').write_text(page, 'utf8')
print(f'Gallery and source manifest: {len(images)} screenshots')
