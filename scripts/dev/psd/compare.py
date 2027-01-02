"""How far what the app drew of each Photoshop file is from the picture the
file holds of itself, farthest first. That picture is read from the bytes
here and brought to sRGB through the file's own profile, as Photoshop shows
it. Needs Pillow and numpy.

python3 scripts/dev/psd/compare.py <folder> [sheet.png]
With a sheet: the twenty-four farthest side by side (theirs, ours).
"""
import io
import json
import os
import struct
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageCms, ImageDraw

Image.MAX_IMAGE_PIXELS = None
folder = sys.argv[1]
COLORS = {0: 1, 1: 1, 2: 1, 3: 3, 4: 4, 8: 1, 9: 3}
# A file whose CMYK names no profile is in Photoshop's default one (SWOP),
# which this file embeds.
SWOP = "kde__cmyka-8bits.psd"


def unpacked(data, size):
    out, at = bytearray(), 0
    while at < len(data) and len(out) < size:
        n = data[at]
        at += 1
        if n < 128:
            out += data[at : at + n + 1]
            at += n + 1
        elif n > 128:
            out += data[at : at + 1] * (257 - n)
            at += 1
    return bytes(out[:size]).ljust(size, b"\0")


def read(path):
    """The file's own picture: its planes as 0-1 (32 bits: as they are), its mode, image resources and transparency."""
    b = open(path, "rb").read()
    _, big, channels, height, width, depth, mode = struct.unpack(">4sH6xHIIHH", b[:26])
    big = big == 2
    at = 26
    size = struct.unpack(">I", b[at : at + 4])[0]
    palette = b[at + 4 : at + 4 + size]
    at += 4 + size
    size = struct.unpack(">I", b[at : at + 4])[0]
    at, end = at + 4, at + 4 + size
    kept = {}
    while at + 12 <= end:
        key = struct.unpack(">H", b[at + 4 : at + 6])[0]
        name = (b[at + 6] + 2) & ~1
        length = struct.unpack(">I", b[at + 6 + name : at + 10 + name])[0]
        kept.setdefault(key, b[at + 10 + name : at + 10 + name + length])
        at += 10 + name + length + (length & 1)
    at, wide = end, 8 if big else 4
    size = int.from_bytes(b[at : at + wide], "big")
    start, at = at + wide, at + wide + size
    clear = False
    if size:
        info = int.from_bytes(b[start : start + wide], "big")
        count = start + wide if info else -1
        for key in (b"Lr16", b"Lr32"):
            found = b.find(b"8BIM" + key, start, at)
            if count < 0 and found >= 0:
                count = found + 8 + wide
        # A negative count of layers, or at 16 and 32 bits a block of its own.
        clear = count > 0 and struct.unpack(">h", b[count : count + 2])[0] < 0
        clear = clear or any(b.find(b"8BIM" + key, start, at) >= 0 for key in (b"Mtrn", b"Mt16", b"Mt32"))
    version = kept.get(1057)
    if version and version[4] == 0:
        return None
    packed = struct.unpack(">H", b[at : at + 2])[0]
    at += 2
    row = (width + 7) // 8 if depth == 1 else width * depth // 8
    if packed == 1:
        counts = np.frombuffer(b, ">u4" if big else ">u2", height * channels, at).astype(int)
        at += height * channels * (4 if big else 2)
        rows = []
        for length in counts:
            rows.append(unpacked(b[at : at + length], row))
            at += length
        raw = b"".join(rows)
    else:
        raw = b[at : at + row * height * channels].ljust(row * height * channels, b"\0")
    if depth == 1:
        bits = np.unpackbits(np.frombuffer(raw, "u1").reshape(channels, height, row), axis=2)
        planes = 1.0 - bits[:, :, :width]
    else:
        kind, top = {8: ("u1", 255), 16: (">u2", 65535), 32: (">f4", 1)}[depth]
        planes = np.frombuffer(raw, kind).reshape(channels, height, width) / top
    return planes, mode, depth, kept, clear, palette


def through(profile, mode, planes):
    """Planes (bytes of 0-1) through a profile to sRGB, as Photoshop converts: relative, the black point kept."""
    bands = np.clip(np.rint(planes * 255), 0, 255).astype("u1")
    picture = Image.merge(mode, [Image.fromarray(band) for band in bands]) if len(bands) > 1 else Image.fromarray(bands[0])
    done = ImageCms.profileToProfile(
        picture,
        profile,
        ImageCms.createProfile("sRGB"),
        renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC,
        outputMode="RGB",
        flags=ImageCms.Flags.BLACKPOINTCOMPENSATION,
    )
    return np.moveaxis(np.asarray(done).astype(float), 2, 0) / 255


def encoded(light):
    light = np.clip(light, 0, 1)
    return np.where(light <= 0.0031308, light * 12.92, 1.055 * light ** (1 / 2.4) - 0.055)


def lab(planes, depth):
    # 8 bits: a and b from 128; 16 bits: 256 times that.
    top = 255 if depth == 8 else 65535 / 256
    l, a, b = planes[0] * 100, planes[1] * top - 128, planes[2] * top - 128
    y = (l + 16) / 116
    f = np.stack([y + a / 500, y, y - b / 200])
    xyz = np.where(f > 6 / 29, f**3, (f - 4 / 29) * 3 * (6 / 29) ** 2)
    xyz = xyz * np.array([0.9642, 1, 0.8249])[:, None, None]
    to = np.array([[3.1338561, -1.6168667, -0.4906146], [-0.9787684, 1.9161415, 0.0334540], [0.0719453, -0.2289914, 1.4052427]])
    return encoded(np.einsum("ij,jhw->ihw", to, xyz))


def merged(path):
    """The picture of the file, RGBA 0-255; None when it says that it holds none."""
    got = read(path)
    if got is None:
        return None
    planes, mode, depth, kept, clear, palette = got
    profile = kept.get(1039)
    if mode not in COLORS:
        # Multichannel: inks of its own, and nobody's picture of it to go by.
        return None
    count = COLORS[mode]
    shown, extra = kept.get(1077, b""), len(planes) - count - (1 if clear else 0)
    kinds = [shown[at + 12] for at in range(4, len(shown) - 12, 13)]
    if extra > 0 and 2 in kinds[-extra:]:
        # Spot inks: how Photoshop lays them over is in no document.
        return None
    color, alpha = planes[:count], planes[count] if clear and len(planes) > count else None
    if alpha is not None and mode != 4:
        # The colors of see-through pixels are kept over white.
        at = np.clip(alpha, 0, 1)
        white = np.array([1, 0.5, 0.5] if mode == 9 else [1])[:, None, None]
        color = np.where(at > 0, (color - white * (1 - at)) / np.maximum(at, 1e-6), color)
    if mode == 2:
        if 1047 in kept:
            alpha = (np.rint(color[0] * 255) != struct.unpack(">h", kept[1047][:2])[0]).astype(float)
        table = np.frombuffer(palette[:768], "u1").reshape(3, 256) / 255
        color = table[:, np.rint(color[0] * 255).astype(int)]
    elif mode == 9:
        color = lab(color, depth)
    elif depth == 32:
        color = np.repeat(encoded(color), 3 // count, 0)
    elif mode == 4:
        profile = profile or read(os.path.join(folder, SWOP))[3][1039]
        color = through(io.BytesIO(profile), "CMYK", 1 - color)
    elif profile and mode in (1, 3):
        color = through(io.BytesIO(profile), "L" if count == 1 else "RGB", color)
    elif count == 1:
        color = np.repeat(color, 3, 0)
    alpha = np.ones(color.shape[1:]) if alpha is None else alpha
    return np.moveaxis(np.clip(np.concatenate([color, alpha[None]]), 0, 1), 0, 2) * 255


def over(pixels, paper):
    alpha = pixels[..., 3:] / 255
    return pixels[..., :3] * alpha + paper * (1 - alpha)


def compared(file):
    path = os.path.join(folder, file)
    if not os.path.exists(path + ".json"):
        return (file, "not reached", 0, "")
    said = " | ".join(json.load(open(path + ".json"))["said"]).replace("\n", " ")
    if not os.path.exists(path + ".ours.png"):
        return (file, "NOT OPENED", 999, said[-60:])
    theirs = merged(path)
    if theirs is None:
        return (file, "no merged picture", 0, said)
    ours = np.asarray(Image.open(path + ".ours.png").convert("RGBA")).astype(float)
    if theirs.shape != ours.shape:
        return (file, f"size {theirs.shape} {ours.shape}", 998, said)
    off = np.maximum(
        np.abs(over(theirs, 255) - over(ours, 255)),
        np.abs(over(theirs, 0) - over(ours, 0)),
    ).max(-1)
    told = f"mean {off.mean():.2f} max {off.max():.0f} over8 {(off > 8).mean() * 100:.2f}%"
    return (file, told, off.mean(), said[:160])


def sheet_of(rows, to):
    size = 200
    names = [row[0] for row in rows if row[1].startswith("mean")][:24]
    sheet = Image.new("RGB", (size * 6 + 10, 8 * (size + 14)), "#888")
    draw = ImageDraw.Draw(sheet)
    for at, name in enumerate(names):
        x, y = at % 3 * (2 * size + 4), at // 3 * (size + 14)
        path = os.path.join(folder, name)
        theirs = Image.fromarray(np.rint(merged(path)).astype("u1"), "RGBA")
        for side, picture in enumerate((theirs, Image.open(path + ".ours.png").convert("RGBA"))):
            picture.thumbnail((size - 4, size - 4))
            paper = Image.new("RGBA", picture.size, "#fff")
            paper.alpha_composite(picture)
            sheet.paste(paper.convert("RGB"), (x + side * size, y + 12))
        draw.text((x, y), name[:60], fill="black")
    sheet.save(to)


if __name__ == "__main__":
    files = sorted(file for file in os.listdir(folder) if file.lower().endswith((".psd", ".psb")))
    with ProcessPoolExecutor() as all_cores:
        rows = list(all_cores.map(compared, files, chunksize=4))
    rows.sort(key=lambda row: -row[2])
    for file, told, _, said in rows:
        print(file, told, said, sep="  ")
    means = [row[2] for row in rows if row[1].startswith("mean")]
    print(len(rows), "files,", len(means), "compared, within 1:", sum(mean <= 1 for mean in means))
    if len(sys.argv) > 2:
        sheet_of(rows, sys.argv[2])
