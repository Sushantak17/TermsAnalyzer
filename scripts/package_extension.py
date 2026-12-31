"""Package the Vite output in a reproducible, unpack-and-load Chrome release."""

import hashlib
import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "frontend"
BUILD = ROOT / "dist-extension"
OUTPUT = ROOT / "dist-chrome"
ZIP = OUTPUT / "TermsAnalyzer-Chrome.zip"


def package():
    OUTPUT.mkdir(exist_ok=True)
    with zipfile.ZipFile(ZIP, "w") as archive:
        for path in sorted(BUILD.rglob("*")):
            if not path.is_file() or path.name.startswith("."):
                continue
            info = zipfile.ZipInfo(path.relative_to(BUILD).as_posix())
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
    with zipfile.ZipFile(ZIP) as archive:
        version = json.loads(archive.read("manifest.json"))["version"]
    digest = hashlib.sha256(ZIP.read_bytes()).hexdigest()
    ZIP.with_suffix(".zip.sha256").write_text(f"{digest}  {ZIP.name}\n")
    print(f"Chrome v{version}: {ZIP.name} ({ZIP.stat().st_size:,} bytes)")
    print(f"SHA-256: {digest}")


if __name__ == "__main__":
    package()
