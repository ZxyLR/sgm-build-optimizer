#!/usr/bin/env python3
"""
v197 Asset Slimming Script for ZxyLR/sgm-build-optimizer
1. Converts data/gbuffer/*.png -> bit-exact lossless WebP (exact=True, max_diff=0 across RGBA),
   then deletes the original .png files.
2. Removes 47 unreferenced duplicate assets:
   - data/art/cardkit/ (34 files)
   - 13 unused root .png files in data/art/card/
"""

from pathlib import Path
import shutil
import subprocess
import sys

REPO_ROOT = Path(__file__).resolve().parent.parent
GBUFFER_DIR = REPO_ROOT / "data" / "gbuffer"
CARDKIT_DIR = REPO_ROOT / "data" / "art" / "cardkit"
UNUSED_CARD_PNGS = [
    "Assist.png",
    "BB1.png",
    "BB2.png",
    "BB3.png",
    "Gear.png",
    "Health.png",
    "Info.png",
    "Power.png",
    "Ring.png",
    "SM.png",
    "Star.png",
    "cost.png",
    "heart.png",
]


def convert_gbuffer_pillow(png_files):
    from PIL import Image, ImageChops

    total_before = 0
    total_after = 0
    for png_path in png_files:
        webp_path = png_path.with_suffix(".webp")
        before = png_path.stat().st_size
        with Image.open(png_path) as img:
            rgba = img.convert("RGBA")
            rgba.save(
                webp_path,
                format="WEBP",
                lossless=True,
                exact=True,
                method=6,
                quality=100,
            )
            with Image.open(webp_path) as check:
                check_rgba = check.convert("RGBA")
                diff = ImageChops.difference(rgba, check_rgba)
                extrema = diff.getextrema()
                max_diff = max(hi for _, hi in extrema)
                if max_diff != 0:
                    webp_path.unlink(missing_ok=True)
                    raise RuntimeError(
                        f"Pixel mismatch on {png_path.name}: max_diff={max_diff}"
                    )
        after = webp_path.stat().st_size
        total_before += before
        total_after += after
        pct = (1 - after / before) * 100
        print(
            f"[OK] {png_path.name} -> {webp_path.name}: "
            f"{before/1024:.1f} KB -> {after/1024:.1f} KB (-{pct:.1f}%, max_diff=0)"
        )
        png_path.unlink()
    return total_before, total_after


def convert_gbuffer_cwebp(png_files):
    cwebp = shutil.which("cwebp")
    if not cwebp:
        raise RuntimeError(
            "Neither Pillow (pip install Pillow) nor cwebp is available. "
            "Please run `pip install Pillow` and re-run this script."
        )
    total_before = 0
    total_after = 0
    for png_path in png_files:
        webp_path = png_path.with_suffix(".webp")
        before = png_path.stat().st_size
        subprocess.run(
            [cwebp, "-lossless", "-exact", "-m", "6", "-q", "100", str(png_path), "-o", str(webp_path)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        after = webp_path.stat().st_size
        total_before += before
        total_after += after
        pct = (1 - after / before) * 100
        print(
            f"[OK] {png_path.name} -> {webp_path.name}: "
            f"{before/1024:.1f} KB -> {after/1024:.1f} KB (-{pct:.1f}%)"
        )
        png_path.unlink()
    return total_before, total_after


def main():
    png_files = sorted(GBUFFER_DIR.glob("*.png"))
    if png_files:
        print(f"Converting {len(png_files)} G-Buffer PNG files to bit-exact lossless WebP...")
        try:
            import PIL  # noqa: F401
            before, after = convert_gbuffer_pillow(png_files)
        except ImportError:
            before, after = convert_gbuffer_cwebp(png_files)
        print(
            f"G-Buffer total: {before/1024/1024:.2f} MB -> {after/1024/1024:.2f} MB "
            f"(saved {(before - after)/1024/1024:.2f} MB, -{(1 - after/before)*100:.1f}%)"
        )
    else:
        print("No data/gbuffer/*.png found (already converted).")

    removed_files = 0
    removed_bytes = 0

    if CARDKIT_DIR.exists():
        for f in CARDKIT_DIR.rglob("*"):
            if f.is_file():
                removed_files += 1
                removed_bytes += f.stat().st_size
        shutil.rmtree(CARDKIT_DIR)
        print(f"[DEL] Removed directory {CARDKIT_DIR.relative_to(REPO_ROOT)}/")

    card_dir = REPO_ROOT / "data" / "art" / "card"
    for name in UNUSED_CARD_PNGS:
        p = card_dir / name
        if p.exists():
            removed_files += 1
            removed_bytes += p.stat().st_size
            p.unlink()
            print(f"[DEL] Removed {p.relative_to(REPO_ROOT)}")

    print(f"Cleanup complete: {removed_files} duplicate files removed ({removed_bytes/1024:.1f} KB).")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        sys.exit(1)
