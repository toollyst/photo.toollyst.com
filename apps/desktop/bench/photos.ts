// The bench's input photos, made in code (no binaries in the repository):
// small scenes with a sky, a sun and ground, so a model sees "a photo" and
// the checkers know exactly what went in.
import { deflateSync } from 'node:zlib';

export type Rgb = [number, number, number];

export type Photo = {
  name: string;
  mimeType: 'image/png';
  buffer: Buffer<ArrayBuffer>;
};

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, data: Buffer) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  let c = 0xffffffff;
  for (const byte of body) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, body, crc]);
}

/** A PNG whose pixel at (x, y) is `color(x / width, y / height)`. */
function png(
  name: string,
  width: number,
  height: number,
  color: (u: number, v: number) => Rgb,
): Photo {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const pixels = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 3);
    for (let x = 0; x < width; x++) {
      const [r, g, b] = color(x / width, y / height);
      pixels[row + 1 + x * 3] = r;
      pixels[row + 2 + x * 3] = g;
      pixels[row + 3 + x * 3] = b;
    }
  }
  return {
    name,
    mimeType: 'image/png',
    buffer: Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(pixels)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  };
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

/** A landscape: sky over ground with a sun; the colors make each one its own. */
export function scene(
  name: string,
  width: number,
  height: number,
  { sky, ground, sun }: { sky: [Rgb, Rgb]; ground: [Rgb, Rgb]; sun: Rgb },
): Photo {
  const horizon = 0.62;
  return png(name, width, height, (u, v) => {
    const dx = (u - 0.7) * (width / height);
    const dy = v - 0.3;
    if (dx * dx + dy * dy < 0.012) return sun;
    return v < horizon
      ? mix(sky[0], sky[1], v / horizon)
      : mix(ground[0], ground[1], (v - horizon) / (1 - horizon));
  });
}

/** Black to white, left to right: every tone, for tone edits. */
export const grayRamp = (name: string, width: number, height: number) =>
  png(name, width, height, (u) => {
    const level = Math.round(u * 255);
    return [level, level, level];
  });

/** Five scenes of cool, neutral light: room for a warm look to show. */
export const coolScenes = (): Photo[] =>
  [
    { sky: [90, 130, 190], ground: [70, 90, 80], sun: [230, 235, 240] },
    { sky: [120, 140, 170], ground: [90, 100, 110], sun: [220, 225, 235] },
    { sky: [70, 110, 160], ground: [60, 80, 90], sun: [210, 220, 235] },
    { sky: [140, 150, 165], ground: [100, 105, 100], sun: [240, 240, 240] },
    { sky: [100, 120, 150], ground: [80, 85, 95], sun: [225, 230, 240] },
  ].map((colors, index) =>
    scene(`beach-${index + 1}.png`, 900, 600, {
      sky: [colors.sky as Rgb, mix(colors.sky as Rgb, [255, 255, 255], 0.5)],
      ground: [colors.ground as Rgb, mix(colors.ground as Rgb, [0, 0, 0], 0.4)],
      sun: colors.sun as Rgb,
    }),
  );

/**
 * People's faces on a wall, drawn plainly: an oval face, eyes and a mouth
 * for each, centred at `x`, `y` (0–1) and `size` wide, where the face
 * stand-in (`@photo/engine/testing`) puts them, so a look at the photo shows
 * what the model found. Square, as the stand-in's rings are in 0–1 of each side.
 */
export function portrait(
  name: string,
  side: number,
  faces: { x: number; y: number; size: number }[],
): Photo {
  const skin: Rgb[] = [
    [233, 196, 170],
    [176, 128, 96],
  ];
  return png(name, side, side, (u, v) => {
    for (const [index, { x, y, size }] of faces.entries()) {
      // In units of the face's half width.
      const fx = (u - x) / (size / 2);
      const fy = (v - y) / (size / 2);
      const inside = (cx: number, cy: number, rx: number, ry: number) =>
        ((fx - cx) / rx) ** 2 + ((fy - cy) / ry) ** 2 < 1;
      if (!inside(0, 0, 1, 1.3)) continue;
      if (inside(-0.4, -0.4, 0.2, 0.08) || inside(0.4, -0.4, 0.2, 0.08)) {
        return [40, 30, 30];
      }
      if (inside(0, 0.65, 0.33, 0.1)) return [170, 70, 80];
      return skin[index % skin.length];
    }
    return mix([200, 205, 215], [150, 160, 175], v);
  });
}

/** Where `spottedWall`'s spots are (0–1) and how wide (of the width). */
export const SPOTS = [
  { x: 0.28, y: 0.35 },
  { x: 0.62, y: 0.58 },
  { x: 0.8, y: 0.3 },
];
export const SPOT_SIZE = 0.025;

/** A plain wall, light at the top to a little darker below, with dark spots on it. */
export const spottedWall = (name: string, width: number, height: number) =>
  png(name, width, height, (u, v) => {
    for (const spot of SPOTS) {
      const dx = (u - spot.x) * (width / height);
      const dy = v - spot.y;
      if (Math.hypot(dx, dy) < (SPOT_SIZE / 2) * (width / height)) {
        return [62, 55, 50];
      }
    }
    return mix([214, 206, 192], [176, 168, 154], v);
  });

/** Where `shadowedScene`'s shadow ends: everything left of it is darker. */
export const SHADOW_EDGE = 0.4;

/** A scene whose left part lies in shadow (half its light), the rest as it was. */
export function shadowedScene(name: string, width: number, height: number) {
  const lit = (v: number): Rgb =>
    v < 0.6
      ? mix([120, 170, 220], [200, 225, 240], v / 0.6)
      : mix([110, 150, 80], [70, 100, 50], (v - 0.6) / 0.4);
  return png(name, width, height, (u, v) => {
    const color = lit(v);
    return u < SHADOW_EDGE ? mix(color, [0, 0, 0], 0.5) : color;
  });
}
