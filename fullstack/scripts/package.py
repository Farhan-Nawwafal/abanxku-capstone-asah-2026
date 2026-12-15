"""Package the FS project, private originals, and the Streamlit integration."""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[1]
output = root / "artifacts"
prefix = "yonk_jaya/"
folders = {"src", "public", "data", "prisma", "scripts", "tests", "docs", ".github", "desktop", "streamlit"}
files = {
    "README.md", "package.json", "package-lock.json", "tsconfig.json",
    "next.config.ts", "postcss.config.mjs", "eslint.config.mjs", "prisma.config.ts",
    ".gitignore", ".gitattributes", ".dockerignore", ".vercelignore", ".env.example",
    ".prettierignore", "Dockerfile", "compose.yml", "compose.production.yml", "vercel.json",
    ".streamlit/config.toml", ".devcontainer/devcontainer.json",
}
ignored_parts = {"node_modules", "generated", "__pycache__", "private", ".work", ".next",
                 ".git", ".vscode", "backups", "dist", "build", ".venv", ".vercel"}
local_only = {
    "docs/SOURCE-STATES.md", "docs/UI-REVISION.md", "docs/CAPSTONE-CHECKLIST.md",
    "docs/AI-AND-TIMELINE.md", "scripts/audit_sources.py", "scripts/document-audit.py",
    "desktop/ui/hero-dashboard.png",
}
handoff = {
    "app.py": "streamlit/app.py",
    "dashboard_theme.py": "streamlit/dashboard_theme.py",
    "historical_data.py": "streamlit/historical_data.py",
    "report_charts.py": "streamlit/report_charts.py",
    "report_access.py": "streamlit/report_access.py",
    "report_navigation.py": "streamlit/report_navigation.py",
    "data/historical-analytics.json": "data/historical-analytics.json",
    "requirements.txt": "streamlit/requirements.txt",
    "PANDUAN.md": "docs/SERAH-TERIMA-STREAMLIT.md",
    ".streamlit/config.toml": ".streamlit/config.toml",
    ".streamlit/secrets.example.toml": "streamlit/.streamlit/secrets.example.toml",
    "database-reporting-role.sql": "scripts/database-reporting-role.sql",
}


def shareable(path):
    rel = path.relative_to(root)
    return (
        path.resolve().is_relative_to(root)
        and (rel.parts[0] in folders or rel.as_posix() in files)
        and not ignored_parts.intersection(rel.parts)
        and rel.as_posix() not in local_only
        and not rel.as_posix().startswith("docs/audit/")
        and rel.name.lower() not in {"secrets.toml", "perintah perbaikan.txt"}
        and (not rel.name.startswith(".env") or rel.name == ".env.example")
        and rel.suffix not in {".log", ".pyc", ".tsbuildinfo"}
    )


def git(*args):
    return subprocess.check_output(["git", *args], cwd=root, stderr=subprocess.DEVNULL)


def build_source(target):
    try:
        subtree = git("rev-parse", "--show-prefix").decode().strip()
        git("cat-file", "-e", f"HEAD:{subtree}package.json")
    except (FileNotFoundError, subprocess.CalledProcessError):
        # Source ZIPs remain independently usable without a Git checkout.
        candidates = [root / name for name in files]
        for folder in folders:
            for base, directories, names in os.walk(root / folder):
                directories[:] = [d for d in directories if d not in ignored_parts]
                candidates.extend(Path(base) / name for name in names)
    else:
        if not git("status", "--porcelain", "--", "."):
            ref = "HEAD:" + subtree.rstrip("/") if subtree else "HEAD"
            git("archive", "--format=zip", "--prefix=" + prefix, "--output=" + str(target), ref)
            return
        candidates = [root / os.fsdecode(p) for p in
                      git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ".").split(b"\0") if p]
        print("ZIP menggunakan salinan kerja, termasuk perubahan sumber yang belum dikomit.")

    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(set(candidates)):
            if path.is_file() and shareable(path):
                archive.write(path, prefix + path.relative_to(root).as_posix())


def metadata(path):
    with zipfile.ZipFile(path) as archive:
        if archive.testzip() is not None:
            raise ValueError("ZIP tidak dapat diverifikasi: " + path.name)
        count = sum(not entry.is_dir() for entry in archive.infolist())
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b""):
            digest.update(chunk)
    return {"file": path.name, "files": count, "bytes": path.stat().st_size, "sha256": digest.hexdigest()}


def get_secret_values():
    values = []
    env = root / ".env"
    for line in env.read_text("utf-8").splitlines() if env.is_file() else ():
        key, _, value = line.partition("=")
        value = value.strip().strip('"').strip("'")
        if key in {"SEED_ADMIN_PASSWORD", "DATABASE_URL", "SMTP_PASSWORD", "AI_API_KEY", "MODEL_SERVICE_TOKEN"} and len(value) > 8:
            values.append(value.encode())
    return values


def build_streamlit(target, read_member):
    secrets = get_secret_values()
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, rel in handoff.items():
            if not shareable(root / rel):
                raise ValueError("Berkas paket dasbor tidak diizinkan: " + rel)
            contents = read_member(rel)
            if any(secret in contents for secret in secrets):
                raise ValueError("Rahasia terdeteksi pada " + rel)
            member = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            member.create_system = 3
            member.external_attr = 0o100644 << 16
            if Path(name).suffix in {".py", ".txt", ".md", ".toml", ".sql", ".json", ".css"}:
                contents = contents.replace(b"\r\n", b"\n")
            archive.writestr(member, contents, compress_type=zipfile.ZIP_DEFLATED)


def package_streamlit_only(target):
    if target.suffix.lower() != ".zip":
        raise ValueError("Gunakan nama berkas keluaran dengan ekstensi .zip.")
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as directory:
        staged = Path(directory) / target.name
        build_streamlit(staged, lambda rel: (root / rel).read_bytes())
        report = metadata(staged)
        os.replace(staged, target)
    print(json.dumps(report, indent=2))


def main():
    output.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=output) as directory:
        stage = Path(directory)
        source = stage / "yonk-jaya-project.zip"
        build_source(source)
        ds = stage / "dashboard-bengkel-integrasi.zip"
        with zipfile.ZipFile(source) as archive:
            secrets = get_secret_values()
            for entry in archive.infolist():
                if entry.is_dir():
                    continue
                rel = entry.filename.removeprefix(prefix)
                if not entry.filename.startswith(prefix) or not shareable(root / rel):
                    raise ValueError("Berkas lokal dalam ZIP sumber: " + rel)
                contents = archive.read(entry)
                if any(value in contents for value in secrets):
                    raise ValueError("Rahasia terdeteksi pada " + rel)
            build_streamlit(ds, lambda rel: archive.read(prefix + rel))
        targets = [source, ds]
        originals = root / "Dokumen Capstone"
        if originals.is_dir():
            private = stage / "yonk-jaya-lengkap-private.zip"
            shutil.copyfile(source, private)
            with zipfile.ZipFile(private, "a", zipfile.ZIP_DEFLATED) as archive:
                for path in sorted(originals.rglob("*")):
                    if path.is_file() and path.resolve().is_relative_to(originals):
                        archive.write(path, prefix + path.relative_to(root).as_posix())
                archive.writestr("BACA-DULU.txt", "Arsip privat tim berisi dokumen internal. Untuk berbagi kode, gunakan yonk_jaya.zip.\n")
            targets.append(private)
        existing_ae = output / "ae-engineer.zip"
        inventory = [metadata(path) for path in targets]
        inventory.append({**inventory[0], "file": "YONK-JAYA-Capstone.zip"})
        if existing_ae.is_file():
            inventory.append(metadata(existing_ae))
        inventory.sort(key=lambda item: item["file"])
        sums = stage / "SHA256SUMS.txt"
        manifest = stage / "manifest.json"
        sums.write_text("".join(f"{item['sha256']}  {item['file']}\n" for item in inventory), encoding="utf-8")
        manifest.write_text(json.dumps(inventory, indent=2) + "\n", encoding="utf-8")
        for path in targets:
            os.replace(path, output / path.name)
        for alias in [output / "YONK-JAYA-Capstone.zip", root / "yonk_jaya.zip"]:
            delivery = stage / alias.name
            shutil.copyfile(output / source.name, delivery)
            os.replace(delivery, alias)
        for record in [sums, manifest]:
            os.replace(record, output / record.name)
    print("ZIP proyek, paket Streamlit, dan checksum telah diperbarui.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--streamlit-only", nargs="?", type=Path, metavar="ZIP",
                        const=output / "dashboard-bengkel-integrasi.zip",
                        help="Kemas hanya dasbor Streamlit ke arsip tujuan.")
    args = parser.parse_args()
    if args.streamlit_only is None:
        main()
    else:
        package_streamlit_only(args.streamlit_only)
