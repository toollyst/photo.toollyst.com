"""Deep files read by other programs' decoders (foreign-readers.test.ts).

Reads every file `made.json` names in the folder given and compares its
size and the pixels chosen with what they were made from. Needs tifffile,
imagecodecs, OpenEXR, psd-tools and numpy.
"""
import importlib.metadata
import json
import sys
from pathlib import Path

import imagecodecs
import numpy
import OpenEXR
import tifffile
from psd_tools import PSDImage

folder = Path(sys.argv[1])


def read(name, kind, points):
    """Its height, width, and its samples at `points` (x, y), 0-1 or floats."""
    path = folder / name
    if kind == "png":
        rows = imagecodecs.png_decode(path.read_bytes())
    elif kind == "tiff":
        with tifffile.TiffFile(path) as file:
            page = file.pages[0]
            size = page.shape[:2]
            step = page.rowsperstrip
            strip = {}
            out = []
            # A strip at a time: the file may be larger than the memory.
            for x, y in points:
                k = y // step
                if k not in strip:
                    file.filehandle.seek(page.dataoffsets[k])
                    data = file.filehandle.read(page.databytecounts[k])
                    strip = {k: page.decode(data, k)[0].reshape(-1, size[1], page.samplesperpixel)}
                out.append(strip[k][y - k * step, x])
            return (*size, out, file.is_bigtiff)
    elif kind == "exr":
        with OpenEXR.File(str(path)) as file:
            rows = next(iter(file.channels().values())).pixels
    else:
        image = PSDImage.open(path)
        rows = image.numpy()
        for layer in image.descendants():
            assert layer.numpy() is not None, layer.name
    return (*rows.shape[:2], [rows[y, x] for x, y in points], False)


for name, about in json.loads((folder / "made.json").read_text()).items():
    height, width, samples, big = read(name, about["kind"], about["points"])
    assert [width, height] == about["size"], (name, width, height)
    assert big == about["big"], (name, "BigTIFF", big)
    for sample, expected in zip(samples, about["samples"], strict=True):
        values = numpy.asarray(sample, dtype=numpy.float64) / about["full"]
        apart = abs(values[: len(expected)] - expected).max()
        assert apart <= about["within"], (name, values, expected)
    print(f"{name}: {width} x {height}{' BigTIFF' if big else ''}, {len(samples)} pixels")

names = ["tifffile", "imagecodecs", "OpenEXR", "psd-tools"]
print(", ".join(f"{each} {importlib.metadata.version(each)}" for each in names))
