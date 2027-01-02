"""How far what the app drew of each Photoshop file is from the picture the
file holds of itself, farthest first. Needs Pillow, numpy and ImageMagick.

python3 scripts/dev/psd/compare.py <folder> [sheet.png]
With a sheet: the twenty-four farthest side by side (theirs, ours).
"""
import json
import os
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None
folder = sys.argv[1]


def merged(path):
    out = path + ".merged.png"
    if not os.path.exists(out):
        subprocess.run(
            ["convert", path + "[0]", "-colorspace", "sRGB", "-depth", "8", "PNG32:" + out],
            capture_output=True,
            timeout=120,
        )
    return np.asarray(Image.open(out).convert("RGBA")).astype(float) if os.path.exists(out) else None


def over(pixels, paper):
    alpha = pixels[..., 3:] / 255
    return pixels[..., :3] * alpha + paper * (1 - alpha)


rows = []
for file in sorted(os.listdir(folder)):
    if not file.lower().endswith((".psd", ".psb")):
        continue
    path = os.path.join(folder, file)
    if not os.path.exists(path + ".json"):
        rows.append((file, "not reached", 0, ""))
        continue
    said = " | ".join(json.load(open(path + ".json"))["said"]).replace("\n", " ")
    if not os.path.exists(path + ".ours.png"):
        rows.append((file, "NOT OPENED", 999, said[-60:]))
        continue
    theirs = merged(path)
    if theirs is None:
        rows.append((file, "no merged picture", 0, said))
        continue
    ours = np.asarray(Image.open(path + ".ours.png").convert("RGBA")).astype(float)
    if theirs.shape != ours.shape:
        rows.append((file, f"size {theirs.shape} {ours.shape}", 998, said))
        continue
    off = np.maximum(
        np.abs(over(theirs, 255) - over(ours, 255)),
        np.abs(over(theirs, 0) - over(ours, 0)),
    ).max(-1)
    told = f"mean {off.mean():.2f} max {off.max():.0f} over8 {(off > 8).mean() * 100:.2f}%"
    rows.append((file, told, off.mean(), said[:160]))
rows.sort(key=lambda row: -row[2])
for file, told, _, said in rows:
    print(file, told, said, sep="  ")
means = [row[2] for row in rows if row[1].startswith("mean")]
print(len(rows), "files,", len(means), "compared, within 1:", sum(mean <= 1 for mean in means))

if len(sys.argv) > 2:
    size = 200
    names = [row[0] for row in rows if row[1].startswith("mean")][:24]
    sheet = Image.new("RGB", (size * 6 + 10, 8 * (size + 14)), "#888")
    draw = ImageDraw.Draw(sheet)
    for at, name in enumerate(names):
        x, y = at % 3 * (2 * size + 4), at // 3 * (size + 14)
        for side, kind in enumerate((".merged.png", ".ours.png")):
            picture = Image.open(os.path.join(folder, name + kind)).convert("RGBA")
            picture.thumbnail((size - 4, size - 4))
            paper = Image.new("RGBA", picture.size, "#fff")
            paper.alpha_composite(picture)
            sheet.paste(paper.convert("RGB"), (x + side * size, y + 12))
        draw.text((x, y), name[:60], fill="black")
    sheet.save(sys.argv[2])
