import { crc32, pixelPng, type TestFile } from '@photo/test-assets';

/*
 * A sheet of paper lying on a table, as a camera with a known lens takes it
 * (docs/build/items/S-15.md): where its corners are is worked out, so what
 * a perspective crop makes of it can be measured.
 */

export type XY = [x: number, y: number];

const DIAGONAL_35 = Math.hypot(36, 24);

type Sheet = {
  /** The photo's size. */
  width: number;
  height: number;
  /** The sheet's, in any unit. */
  paper: XY;
  /** The lens, as on a full frame, in mm; and whether the file says so. */
  focal: number;
  says?: boolean;
  /** How far it leans away, and how far to a side, in degrees. */
  lean: number;
  aside?: number;
  name?: string;
};

/** Dots across and down the sheet, each in its own color, at the crossings of 6 parts of it. */
export const DOTS = [1, 2, 3, 4, 5].flatMap((i) =>
  [1, 2, 3, 4, 5].map((j) => ({
    at: [i / 6, j / 6] as XY,
    color: [40 + i * 30, 30 + j * 35, (i * j * 40) % 200],
  })),
);

/** A little-endian TIFF block that says the 35 mm equivalent alone. */
export function lensExif(focal: number): Buffer {
  const tiff = Buffer.alloc(48);
  tiff.write('II', 0, 'ascii');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  // IFD0: the Exif IFD, at 26. There: FocalLengthIn35mmFilm, one short.
  tiff.writeUInt16LE(1, 8);
  for (const [at, tag, type, value] of [
    [10, 0x8769, 4, 26],
    [28, 0xa405, 3, focal],
  ]) {
    tiff.writeUInt16LE(tag, at);
    tiff.writeUInt16LE(type, at + 2);
    tiff.writeUInt32LE(1, at + 4);
    tiff.writeUInt32LE(value, at + 8);
  }
  tiff.writeUInt16LE(1, 26);
  return tiff;
}

/** A PNG that says what it was taken with. */
export function withExif(png: Buffer, exif: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from('eXIf', 'ascii'), exif]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(exif.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  // After the signature and IHDR.
  const at = 8 + 25;
  return Buffer.concat([
    png.subarray(0, at),
    length,
    body,
    crc,
    png.subarray(at),
  ]);
}

/** The photo of a sheet, and where its corners are on it: 0–1, clockwise from the top left. */
export function sheetPhoto({
  width,
  height,
  paper: [across, down],
  focal,
  says = true,
  lean,
  aside = 0,
  name = 'sheet.png',
}: Sheet): { file: TestFile; corners: XY[] } {
  const f = (focal / DIAGONAL_35) * Math.hypot(width, height);
  const [a, b] = [(lean * Math.PI) / 180, (aside * Math.PI) / 180];
  // Its two ways in front of the camera: leaned back, then turned aside.
  const right = [Math.cos(b), 0, -Math.sin(b)];
  const below = [
    -Math.sin(a) * Math.sin(b),
    Math.cos(a),
    -Math.sin(a) * Math.cos(b),
  ];
  // As far away as it fills most of the photo.
  const far = Math.max(
    (across * f) / (width * 0.62),
    (down * f) / (height * 0.8),
  );
  const place = (s: number, t: number): number[] =>
    [0, 1, 2].map(
      (k) =>
        right[k] * (s - 0.5) * across +
        below[k] * (t - 0.5) * down +
        (k === 2 ? far : 0),
    );
  const seen = (s: number, t: number): XY => {
    const [x, y, z] = place(s, t);
    return [((x / z) * f) / width + 0.5, ((y / z) * f) / height + 0.5];
  };
  const cross = (p: number[], q: number[]) => [
    p[1] * q[2] - p[2] * q[1],
    p[2] * q[0] - p[0] * q[2],
    p[0] * q[1] - p[1] * q[0],
  ];
  const dot = (p: number[], q: number[]) =>
    p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const facing = cross(right, below);
  const png = pixelPng(width, height, (x, y) => {
    const ray = [x + 0.5 - width / 2, y + 0.5 - height / 2, f];
    const reach = (facing[2] * far) / dot(facing, ray);
    const on = ray.map((v, k) => v * reach - (k === 2 ? far : 0));
    const s = dot(on, right) / across + 0.5;
    const t = dot(on, below) / down + 0.5;
    if (s < 0 || t < 0 || s > 1 || t > 1) return [70, 50, 40];
    const near = DOTS.find(
      ({ at }) =>
        Math.hypot((s - at[0]) * across, (t - at[1]) * down) < across / 36,
    );
    return (near?.color ?? [235, 232, 225]) as [number, number, number];
  });
  return {
    file: {
      name,
      mimeType: 'image/png',
      buffer: says ? withExif(png, lensExif(focal)) : png,
    },
    corners: [seen(0, 0), seen(1, 0), seen(1, 1), seen(0, 1)],
  };
}
