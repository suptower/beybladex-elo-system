#!/usr/bin/env python3
"""
Shrink the Bey images: PNG -> WebP at a sensible size.

The original PNGs are up to 8 MB each (3000+ px), but the website shows them at a
few hundred pixels. Every Bey page, hover card and wiki card loads them, so they
dominate the page weight. This tool converts every PNG in docs/data/beys/ to WebP
(longest side at most --max-size, default 800 px = retina-safe), removes the PNG and
rewrites the "image" paths in beys_data.json. It is idempotent: run it again whenever
new Bey images are added.

Usage:
    python src/utils/optimize_bey_images.py [--dir DIR] [--max-size 800] [--quality 85] [--keep-png]
"""

import argparse
import os
import re
import sys

from PIL import Image

_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _root not in sys.path:
    sys.path.insert(0, _root)
del _root
from src.config.paths import BEYS_DIR  # noqa: E402

DEFAULT_MAX_SIZE = 800
DEFAULT_QUALITY = 85
JSON_NAME = "beys_data.json"
_IMAGE_FIELD = re.compile(r'("image"\s*:\s*"[^"]*?)\.png(")')


def convert_image(png_path, max_size=DEFAULT_MAX_SIZE, quality=DEFAULT_QUALITY):
    """Write <name>.webp next to the PNG (longest side <= max_size, alpha kept). Returns the new path."""
    webp_path = os.path.splitext(png_path)[0] + ".webp"
    with Image.open(png_path) as im:
        im = im.convert("RGBA" if "A" in im.getbands() or im.mode == "P" else "RGB")
        im.thumbnail((max_size, max_size), Image.LANCZOS)
        im.save(webp_path, "WEBP", quality=quality, method=6)
    return webp_path


def rewrite_json(json_path, existing_stems):
    """Point "image" fields at .webp where a WebP exists. Text-based, so the file layout stays the same.

    Returns the number of rewritten entries.
    """
    with open(json_path, encoding="utf-8") as fh:
        text = fh.read()
    count = 0

    def swap(match):
        nonlocal count
        stem = os.path.basename(match.group(1).split('"')[-1])
        if stem in existing_stems:
            count += 1
            return match.group(1) + ".webp" + match.group(2)
        return match.group(0)

    new_text = _IMAGE_FIELD.sub(swap, text)
    if new_text != text:
        with open(json_path, "w", encoding="utf-8", newline="") as fh:
            fh.write(new_text)
    return count


def optimize(directory=BEYS_DIR, max_size=DEFAULT_MAX_SIZE, quality=DEFAULT_QUALITY, keep_png=False):
    """Convert all PNGs of `directory`. Returns (converted, bytes_before, bytes_after)."""
    converted, before, after = 0, 0, 0
    for name in sorted(os.listdir(directory)):
        if not name.lower().endswith(".png"):
            continue
        png = os.path.join(directory, name)
        webp = convert_image(png, max_size, quality)
        before += os.path.getsize(png)
        after += os.path.getsize(webp)
        converted += 1
        if not keep_png:
            os.remove(png)
    stems = {os.path.splitext(n)[0] for n in os.listdir(directory) if n.lower().endswith(".webp")}
    json_path = os.path.join(directory, JSON_NAME)
    rewritten = rewrite_json(json_path, stems) if os.path.exists(json_path) else 0
    return converted, before, after, rewritten


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--dir", default=BEYS_DIR)
    parser.add_argument("--max-size", type=int, default=DEFAULT_MAX_SIZE)
    parser.add_argument("--quality", type=int, default=DEFAULT_QUALITY)
    parser.add_argument("--keep-png", action="store_true", help="do not delete the PNG originals")
    args = parser.parse_args(argv)
    if not os.path.isdir(args.dir):
        print(f"Directory not found: {args.dir}")
        return 1
    converted, before, after, rewritten = optimize(args.dir, args.max_size, args.quality, args.keep_png)
    print(f"{converted} image(s) converted: {before / 1e6:.1f} MB -> {after / 1e6:.1f} MB, "
          f"{rewritten} path(s) updated in {JSON_NAME}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
