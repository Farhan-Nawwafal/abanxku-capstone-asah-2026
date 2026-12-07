"""Build a clean source ZIP and a private complete archive. Never include credentials/runtime state."""
from pathlib import Path
import hashlib, json, os, zipfile

root = Path(__file__).resolve().parents[1]
output = root / 'artifacts'
output.mkdir(exist_ok=True)
folders = {'src', 'public', 'data', 'prisma', 'scripts', 'tests', 'docs', '.github', 'desktop', 'streamlit'}
files = {'README.md', 'package.json', 'package-lock.json', 'tsconfig.json',
         'next.config.ts', 'postcss.config.mjs', 'eslint.config.mjs', 'prisma.config.ts',
         '.gitignore', '.gitattributes', '.dockerignore', '.env.example', '.prettierignore', 'Dockerfile', 'compose.yml', 'compose.production.yml'}
ignored_parts = {'node_modules', 'generated', '__pycache__', 'private', '.work', '.next', '.git', '.vscode', 'backups', 'dist', 'build', '.venv'}
local_only = {
    'docs/SOURCE-STATES.md', 'docs/UI-REVISION.md', 'docs/CAPSTONE-CHECKLIST.md',
    'docs/AI-AND-TIMELINE.md', 'scripts/audit_sources.py', 'scripts/document-audit.py',
    'desktop/ui/hero-dashboard.png',
}
sources = []
candidate_files = [root/name for name in files if (root/name).is_file()]
for folder in folders:
    for directory, subdirs, names in os.walk(root / folder):
        subdirs[:] = [name for name in subdirs if name not in ignored_parts]
        candidate_files.extend(Path(directory) / name for name in names)
for p in candidate_files:
    if not p.is_file(): continue
    rel = p.relative_to(root)
    if rel.as_posix() in local_only or rel.as_posix().startswith('docs/audit/'): continue
    if rel.parts[0] not in folders and str(rel) not in files: continue
    if any(x in ignored_parts for x in rel.parts): continue
    if p.name.lower() in {'secrets.toml', 'perintah perbaikan.txt'}: continue
    if p.name.startswith('.env') and p.name != '.env.example': continue
    if p.suffix in {'.log', '.pyc', '.tsbuildinfo'}: continue
    sources.append(p)
sources.sort()
assert sources and all(p.resolve().is_relative_to(root) for p in sources)
assert not any(p.name == '.env' for p in sources)

private_values = []
env_path = root / '.env'
if env_path.exists():
    for line in env_path.read_text('utf8').splitlines():
        key, _, value = line.partition('=')
        if key in {'SEED_ADMIN_PASSWORD', 'DATABASE_URL', 'SMTP_PASSWORD', 'AI_API_KEY'}:
            value = value.strip().strip('"')
            if value and len(value) > 8: private_values.append(value.encode())
for p in sources:
    body = p.read_bytes()
    if any(secret in body for secret in private_values): raise RuntimeError(f'Secret found in source package: {p.relative_to(root)}')

originals = sorted(p for p in (root/'Dokumen Capstone').rglob('*') if p.is_file()) if (root/'Dokumen Capstone').exists() else []
assert all(p.resolve().is_relative_to(root) for p in originals)
products = [('yonk-jaya-project.zip', sources)]
if originals: products.append(('yonk-jaya-lengkap-private.zip', sources + originals))
manifest = []
for name, selected in products:
    target = output/name
    with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for p in selected:
            archive.write(p, 'yonk_jaya/'+p.relative_to(root).as_posix())
        archive.writestr('BACA-DULU.txt',
            'Ekstrak folder yonk_jaya, baca README.md dan docs/SETUP.md.\n'
            'Konfigurasi .env, database runtime, node_modules dan .git tidak disertakan.\n'
            'Arsip lengkap memuat dokumen internal UMKM: simpan privat, jangan unggah publik.\n'
            'Jalankan npm ci, isi .env, migrasi dan seed sebelum demo.\n')
    with zipfile.ZipFile(target) as check:
        assert check.testzip() is None
        assert not any('/.env' in n and not n.endswith('/.env.example') for n in check.namelist())
    result = {'file': name, 'files':len(selected)+1, 'bytes':target.stat().st_size,
              'sha256':hashlib.sha256(target.read_bytes()).hexdigest()}
    manifest.append(result)
    print(f"Created {name}: {result['files']} files, {result['bytes']:,} bytes")
# Drop-in files for the separate Streamlit deployment. Its owner keeps Cloud secrets.
handoff = {
    'app.py': root / 'streamlit/app.py',
    'requirements.txt': root / 'streamlit/requirements.txt',
    'PANDUAN.md': root / 'docs/STREAMLIT.md',
    'SERAH-TERIMA-STREAMLIT.md': root / 'docs/SERAH-TERIMA-STREAMLIT.md',
    '.streamlit/secrets.example.toml': root / 'streamlit/.streamlit/secrets.example.toml',
    'database-reporting-role.sql': root / 'scripts/database-reporting-role.sql',
}
target = output / 'dashboard-bengkel-integrasi.zip'
with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    for name, path in handoff.items():
        archive.write(path, name)
with zipfile.ZipFile(target) as archive:
    assert archive.testzip() is None
    assert all(archive.read(name) == path.read_bytes() for name, path in handoff.items())
manifest.append({'file': target.name, 'files': len(handoff), 'bytes': target.stat().st_size,
                 'sha256': hashlib.sha256(target.read_bytes()).hexdigest()})
(output/'SHA256SUMS.txt').write_text('\n'.join(f"{p['sha256']}  {p['file']}" for p in manifest)+'\n','utf8')
(output/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n','utf8')
print('ZIP integrity and source credential checks passed.')
