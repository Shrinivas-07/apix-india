"""Sync compiled Vite web bundle into Android assets/www/ for offline + hybrid APK builds."""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT / "frontend"
DIST_DIR = FRONTEND_DIR / "dist"
ANDROID_WWW = ROOT / "android" / "app" / "src" / "main" / "assets" / "www"


def main() -> None:
    skip_build = "--skip-build" in sys.argv
    if not skip_build:
        npm_cmd = "npm.cmd" if sys.platform.startswith("win") else "npm"
        subprocess.run([npm_cmd, "--prefix", str(FRONTEND_DIR), "run", "build"], check=True)

    if not DIST_DIR.exists():
        raise FileNotFoundError(f"Missing frontend dist directory: {DIST_DIR}")

    if ANDROID_WWW.exists():
        shutil.rmtree(ANDROID_WWW)
    ANDROID_WWW.mkdir(parents=True, exist_ok=True)
    shutil.copytree(DIST_DIR, ANDROID_WWW, dirs_exist_ok=True)

    total_bytes = sum(p.stat().st_size for p in ANDROID_WWW.rglob("*") if p.is_file())
    print(f"Synced {DIST_DIR} -> {ANDROID_WWW} ({total_bytes / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
