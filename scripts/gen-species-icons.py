#!/usr/bin/env python3
"""Regenerate docs/species-icons/<key>.png thumbnails from the seed-catalog
catalog cutouts (docs/seed-catalog/catalog/<key>.png, 768x1024, 3:4 portrait).

Unlike the original (commit 2a2c456) generator, this does NOT center-crop to
a square -- that cropped the top and/or bottom off tall/short plants. Instead
it resizes the whole 3:4 frame down to a smaller 3:4 tile (96x128), so the
full plant stays visible. Run with: python3 scripts/gen-species-icons.py
"""
import pathlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'docs' / 'seed-catalog' / 'catalog'
DST = ROOT / 'docs' / 'species-icons'
SIZE = (96, 128)  # keep the source's 3:4 aspect, just smaller -- no cropping

def main():
    DST.mkdir(parents=True, exist_ok=True)
    n = 0
    for src in sorted(SRC.glob('*.png')):
        im = Image.open(src).convert('RGBA')
        im = im.resize(SIZE, Image.LANCZOS)
        im.save(DST / src.name, optimize=True)
        n += 1
    print(f'wrote {n} icons to {DST} at {SIZE[0]}x{SIZE[1]} (no crop)')

if __name__ == '__main__':
    main()
