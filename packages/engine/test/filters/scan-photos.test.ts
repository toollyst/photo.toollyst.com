import { describe, expect, it } from 'vitest';

import {
  photosOnScan,
  type Scan,
  type ScannedPhoto,
  scannedCorners,
} from '../../src/filters/scan-photos';

type Laid = ScannedPhoto & {
  /** What is printed at a place of it, 0–1 each way. */
  ink?: (u: number, v: number) => [number, number, number];
};

/** The same each time: a small generator of its own. */
function dice(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const picture = (u: number, v: number): [number, number, number] => [
  90 + 70 * Math.sin(u * 9 + v * 3),
  110 + 60 * Math.sin(v * 11),
  120 + 70 * Math.cos(u * 5 - v * 7),
];

/** A scan with photos laid on its lid, four looks a pixel. */
function scanOf(
  photos: readonly Laid[],
  {
    lid = 246,
    width = 900,
    height = 1200,
    noise = 1.5,
    shade = 4,
    dust = 0,
  } = {},
): Scan {
  const data = new Uint8ClampedArray(width * height * 4);
  const roll = dice(7);
  const turned = photos.map((photo) => ({
    photo,
    cos: Math.cos((photo.angle * Math.PI) / 180),
    sin: Math.sin((photo.angle * Math.PI) / 180),
  }));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0];
      for (const [ox, oy] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ]) {
        const back = lid - (shade * (x + ox)) / width;
        let color = [back, back, back];
        for (const { photo, cos, sin } of turned) {
          const [dx, dy] = [x + ox - photo.x, y + oy - photo.y];
          const u = (dx * cos + dy * sin) / photo.width + 0.5;
          const v = (dy * cos - dx * sin) / photo.height + 0.5;
          if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
          color = (photo.ink ?? picture)(u, v);
        }
        for (let c = 0; c < 3; c++) sum[c] += color[c] / 4;
      }
      const i = (y * width + x) * 4;
      const off = (roll() + roll() + roll() - 1.5) * noise * 2;
      for (let c = 0; c < 3; c++) data[i + c] = sum[c] + off;
      data[i + 3] = 255;
    }
  }
  for (let n = 0; n < dust; n++) {
    const [dx, dy] = [
      Math.floor(roll() * (width - 4)),
      Math.floor(roll() * (height - 4)),
    ];
    for (let y = dy; y < dy + 3; y++) {
      for (let x = dx; x < dx + 3; x++) {
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 255 - lid;
      }
    }
  }
  return { width, height, data };
}

/** Every photo found is the one laid there: as turned, and every corner where it is. */
function expectFound(scan: Scan, laid: readonly Laid[], far = 2.5) {
  const found = photosOnScan(scan);
  expect(found).toHaveLength(laid.length);
  found.forEach((box, i) => {
    expect(Math.abs(box.angle - laid[i].angle)).toBeLessThan(0.3);
    scannedCorners(box).forEach((corner, c) => {
      const is = scannedCorners(laid[i])[c];
      expect(Math.hypot(corner.x - is.x, corner.y - is.y)).toBeLessThan(far);
    });
  });
}

const FOUR: Laid[] = [
  { x: 230, y: 250, width: 330, height: 230, angle: 3.4 },
  { x: 650, y: 260, width: 240, height: 340, angle: -5.1 },
  { x: 220, y: 800, width: 260, height: 380, angle: -1.2 },
  { x: 640, y: 830, width: 380, height: 270, angle: 11 },
];

describe('the photos on a scan', () => {
  it('are found on a white lid, each as turned as it lies', () => {
    expectFound(scanOf(FOUR), FOUR);
  });

  it('are found on a black lid', () => {
    expectFound(scanOf(FOUR, { lid: 14, shade: -5 }), FOUR);
  });

  it('are found among dust', () => {
    expectFound(scanOf(FOUR, { dust: 120 }), FOUR);
  });

  it('are found when one is pale where it ends: a sky as white as the lid', () => {
    const laid: Laid[] = [
      {
        ...FOUR[0],
        // Across the top third of its right side and a part of the top.
        ink: (u, v) => (u > 0.55 && v < 0.35 ? [243, 243, 244] : picture(u, v)),
      },
      FOUR[1],
      {
        ...FOUR[2],
        ink: (u, v) =>
          v < 0.3 && u > 0.2 && u < 0.8 ? [244, 244, 243] : picture(u, v),
      },
      FOUR[3],
    ];
    expectFound(scanOf(laid), laid, 3);
  });

  it('are found with white borders, whose paper is hardly darker than the lid', () => {
    const laid = FOUR.map((photo) => ({
      ...photo,
      ink: (u: number, v: number): [number, number, number] =>
        u < 0.05 || u > 0.95 || v < 0.06 || v > 0.94
          ? [229, 228, 222]
          : picture(u, v),
    }));
    expectFound(scanOf(laid), laid);
  });

  it('are found when dark at their edges on a black lid', () => {
    const laid = FOUR.map((photo) => ({
      ...photo,
      ink: (u: number, v: number): [number, number, number] => {
        const light = Math.min(1, 0.22 + 4 * Math.min(u, v, 1 - u, 1 - v));
        const [r, g, b] = picture(u, v);
        return [26 + r * light, 26 + g * light, 26 + b * light];
      },
    }));
    expectFound(scanOf(laid, { lid: 10 }), laid);
  });

  it('come apart when two of them touch', () => {
    const laid: Laid[] = [
      { x: 250, y: 300, width: 320, height: 420, angle: 2 },
      { x: 590, y: 420, width: 360, height: 250, angle: -4 },
    ];
    const found = photosOnScan(scanOf(laid));
    expect(found).toHaveLength(2);
    found.forEach((box, i) => {
      expect(Math.abs(box.angle - laid[i].angle)).toBeLessThan(0.5);
    });
  });

  it('is one when one lies there, turned by nearly a half of a quarter', () => {
    const laid = [{ x: 450, y: 600, width: 560, height: 380, angle: -38 }];
    expectFound(scanOf(laid), laid);
  });

  it('are none on an empty lid, nor for dust alone', () => {
    expect(photosOnScan(scanOf([]))).toEqual([]);
    expect(photosOnScan(scanOf([], { dust: 200 }))).toEqual([]);
  });
});
