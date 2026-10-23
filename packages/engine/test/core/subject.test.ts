import { describe, expect, it } from 'vitest';

import {
  closerLook,
  contactShadow,
  frameAround,
  lookAgainAt,
  subjectBox,
} from '../../src/core/subject';

/** A size × size grid, 1 inside the cells [x0, x1) × [y0, y1). */
function grid(size: number, x0: number, y0: number, x1: number, y1: number) {
  const data = new Float32Array(size * size);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) data[y * size + x] = 1;
  }
  return { size, data };
}

describe('subjectBox', () => {
  it('is the box of what is clearly subject, in parts of the image', () => {
    expect(subjectBox(grid(100, 20, 10, 60, 90))).toEqual({
      x: 0.2,
      y: 0.1,
      width: 0.4,
      height: 0.8,
    });
  });

  it('leaves out a doubtful edge', () => {
    const mask = grid(10, 2, 2, 8, 8);
    mask.data[0] = 0.4;
    expect(subjectBox(mask)).toEqual({
      x: 0.2,
      y: 0.2,
      width: 0.6,
      height: 0.6,
    });
  });

  it('is not stretched by a stray speck', () => {
    const mask = grid(200, 50, 50, 150, 150);
    mask.data[199 * 200 + 199] = 1;
    expect(subjectBox(mask)).toEqual({
      x: 0.25,
      y: 0.25,
      width: 0.5,
      height: 0.5,
    });
  });

  it('is null when nothing is subject', () => {
    expect(subjectBox({ size: 4, data: new Float32Array(16) })).toBeNull();
  });
});

describe('frameAround', () => {
  const image = { width: 400, height: 300 };
  // The left half of the image.
  const box = { x: 0, y: 0, width: 0.5, height: 1 };

  it('makes a square around the subject, centred, with the margin', () => {
    const frame = frameAround(image, box, {
      aspect: 1,
      margin: 10,
      align: 'center',
    });
    // 300 px of subject is 80% of the side: 375 px.
    expect(frame).toMatchObject({ width: 375, height: 375 });
    expect(frame.x).toBeCloseTo(87.5);
    expect(frame.y).toBeCloseTo(37.5);
  });

  it('fits a wide subject by its width', () => {
    const frame = frameAround(
      image,
      { x: 0.25, y: 0.25, width: 0.5, height: 0.2 },
      { aspect: 1, margin: 10, align: 'center' },
    );
    expect(frame).toMatchObject({ width: 250, height: 250 });
    // 200 × 60 px of subject: 25 px on the sides, 95 above and below.
    expect(frame.x + 100).toBeCloseTo(25);
    expect(frame.y + 75).toBeCloseTo(95);
  });

  it('measures the margin on the shorter side, the same all round', () => {
    const frame = frameAround(image, box, {
      aspect: 4 / 5,
      margin: 10,
      align: 'center',
    });
    const space = 0.1 * frame.width;
    // The subject's height is the tight side: the margin above and below.
    expect(frame.y).toBeCloseTo(space, 0);
    expect(frame.x).toBeGreaterThanOrEqual(space - 0.5);
    expect(frame.width / frame.height).toBeCloseTo(0.8, 2);
  });

  it('stands the subject on the bottom margin', () => {
    const frame = frameAround(
      image,
      { x: 0.25, y: 0.25, width: 0.5, height: 0.2 },
      { aspect: 1, margin: 10, align: 'bottom' },
    );
    expect(frame.y + 75 + 60).toBeCloseTo(250 - 25);
  });

  it('keeps the image’s shape with no aspect', () => {
    const frame = frameAround(image, box, {
      aspect: 0,
      margin: 0,
      align: 'center',
    });
    expect(frame).toMatchObject({ width: 400, height: 300 });
    expect(frame.x).toBeCloseTo(100);
  });

  it('frames a preview as the full-size image, only smaller', () => {
    const options = { aspect: 1, margin: 7.5, align: 'center' } as const;
    const full = frameAround({ width: 4000, height: 3000 }, box, options);
    const preview = frameAround({ width: 2000, height: 1500 }, box, options);
    expect(preview.width * 2).toBeCloseTo(full.width, -1);
    expect(preview.x * 2).toBeCloseTo(full.x, 0);
  });
});

describe('contactShadow', () => {
  const box = { x: 100, y: 50, width: 200, height: 300 };

  it('sits under the middle of the subject’s foot, flat and soft', () => {
    const parts = contactShadow(box, {
      strength: 50,
      size: 100,
      softness: 50,
    });
    expect(parts).toHaveLength(2);
    for (const part of parts) {
      expect(part.cx).toBe(200);
      expect(Math.abs(part.cy - 350)).toBeLessThan(part.ry);
      expect(part.ry).toBeLessThan(part.rx / 4);
      expect(part.alpha).toBeGreaterThan(0);
      expect(part.alpha).toBeLessThanOrEqual(0.5);
    }
    expect(parts[0].rx).toBe(100);
  });

  it('is wider with size and softer with softness', () => {
    const base = { strength: 50, size: 100, softness: 0 };
    const [wide] = contactShadow(box, { ...base, size: 150 });
    expect(wide.rx).toBe(150);
    const [crisp] = contactShadow(box, base);
    const [soft] = contactShadow(box, { ...base, softness: 100 });
    expect(soft.blur).toBeGreaterThan(crisp.blur * 3);
  });

  it('fades out above the picture’s bottom edge, flatter when it must', () => {
    const settings = { strength: 50, size: 100, softness: 60 };
    // The foot at 350; the picture ends 20 px under it (a framed product).
    const parts = contactShadow(box, settings, 370);
    const free = contactShadow(box, settings);
    expect(parts).toHaveLength(2);
    parts.forEach((part, i) => {
      expect(part.cy + part.ry + 2.5 * part.blur).toBeLessThanOrEqual(370);
      expect(part.rx).toBe(free[i].rx);
      expect(part.ry).toBeLessThan(free[i].ry);
    });
    // With room under it, as it was.
    expect(contactShadow(box, settings, 2000)).toEqual(free);
    // A subject the edge cuts: its shadow cut too, as it was.
    expect(contactShadow(box, settings, 350)).toEqual(free);
  });

  it('is nothing at strength 0', () => {
    expect(
      contactShadow(box, { strength: 0, size: 100, softness: 50 }),
    ).toEqual([]);
  });
});

describe('a closer look at a small subject', () => {
  const filled = (size: number, at: (x: number, y: number) => number) => {
    const data = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) data[y * size + x] = at(x, y);
    }
    return { size, data };
  };

  it('looks again round a small subject, with room round it', () => {
    const crop = lookAgainAt({ x: 0.4, y: 0.4, width: 0.2, height: 0.25 });
    expect(crop).not.toBeNull();
    if (!crop) return;
    expect(crop.x).toBeLessThan(0.4);
    expect(crop.y).toBeLessThan(0.4);
    expect(crop.x + crop.width).toBeGreaterThan(0.6);
    expect(crop.y + crop.height).toBeGreaterThan(0.65);
  });

  it('a subject the model saw large enough needs no second look', () => {
    expect(lookAgainAt({ x: 0.1, y: 0.1, width: 0.8, height: 0.5 })).toBeNull();
  });

  it('a second look stays inside the image', () => {
    const crop = lookAgainAt({ x: 0, y: 0.8, width: 0.2, height: 0.2 });
    expect(crop?.x).toBe(0);
    expect((crop?.y ?? 0) + (crop?.height ?? 0)).toBeCloseTo(1);
  });

  it('the closer look decides inside its crop, the first look outside', () => {
    // First look: everything is subject (wrong); the closer look: only its left half.
    const first = filled(8, () => 1);
    const crop = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
    const close = filled(8, (x) => (x < 4 ? 1 : 0));
    const out = closerLook(first, close, crop);
    expect(out.size).toBe(16);
    const at = (u: number, v: number) =>
      out.data[Math.floor(v * out.size) * out.size + Math.floor(u * out.size)];
    // Middle of the crop's right half: the closer look's 0.
    expect(at(0.62, 0.5)).toBeLessThan(0.1);
    // Middle of its left half: 1.
    expect(at(0.38, 0.5)).toBeGreaterThan(0.9);
    // Outside the crop: the first look's 1.
    expect(at(0.05, 0.05)).toBeGreaterThan(0.9);
  });
});

describe('a subject seen in a view of a long picture (RT-36)', () => {
  /** A size × size grid, `at` each cell. */
  const filled = (size: number, at: (x: number, y: number) => number) => {
    const data = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) data[y * size + x] = at(x, y);
    }
    return { size, data };
  };

  it('boxes the subject in the picture’s units, nothing past the picture', () => {
    // A 100 × 400 picture seen in a 400 × 400 square: it is the grid's
    // middle quarter across.
    const view = { x: -1.5, y: 0, width: 4, height: 1 };
    const grid = filled(8, (x, y) =>
      (x === 3 && y >= 2 && y < 6) || x === 0 ? 1 : 0,
    );
    const box = subjectBox({ ...grid, view });
    expect(box?.x).toBeCloseTo(0, 9);
    expect(box?.width).toBeCloseTo(0.5, 9);
    expect(box?.y).toBeCloseTo(0.25, 9);
    expect(box?.height).toBeCloseTo(0.5, 9);
  });

  it('looks again at a subject the model saw small, though it spans the picture', () => {
    // A 1080 × 8100 picture seen 4050 × 8100: a subject 0.9 of its width
    // was a quarter of what the model saw.
    const seenIn = { x: -1.375, y: 0, width: 3.75, height: 1 };
    const box = { x: 0.05, y: 0.45, width: 0.9, height: 0.05 };
    const crop = lookAgainAt(box, seenIn);
    expect(crop).not.toBeNull();
    if (!crop) return;
    expect(crop.x).toBeGreaterThanOrEqual(0);
    expect(crop.x + crop.width).toBeLessThanOrEqual(1);
    expect(crop.y).toBeLessThan(0.45);
    expect(crop.y + crop.height).toBeGreaterThan(0.5);
  });

  it('puts the closer look over the first look’s view', () => {
    // A 1 × 2 picture seen in a square; the first look everywhere subject.
    const view = { x: -0.5, y: 0, width: 2, height: 1 };
    const first = { ...filled(8, () => 1), view };
    // The closer look at the picture's middle (a square of it): its left half.
    const crop = { x: 0, y: 0.25, width: 1, height: 0.5 };
    const close = filled(8, (x) => (x < 4 ? 1 : 0));
    const out = closerLook(first, close, crop);
    // Over the part of the view on the picture: nothing is past its sides.
    const over = { x: 0, y: 0, width: 1, height: 1 };
    expect(out.view).toEqual(over);
    expect(out.size).toBe(8);
    /** The grid at (u, v), 0–1 of the picture. */
    const at = (u: number, v: number) => {
      const x = Math.floor(((u - over.x) / over.width) * out.size);
      const y = Math.floor(((v - over.y) / over.height) * out.size);
      return out.data[y * out.size + x];
    };
    expect(at(0.25, 0.5)).toBeGreaterThan(0.9);
    expect(at(0.75, 0.5)).toBeLessThan(0.1);
    // Outside the closer look: the first look's.
    expect(at(0.75, 0.1)).toBeGreaterThan(0.9);
  });

  it('keeps the closer look’s cells, square in the image’s pixels, over a long view', () => {
    // A 1080 × 8100 image seen 4050 × 8100; the closer look at a band
    // across it, 1080 × 695 px.
    const image = { width: 1080, height: 8100 };
    const view = { x: -1.375, y: 0, width: 3.75, height: 1 };
    const first = { ...filled(320, () => 0), view };
    const crop = { x: 0, y: 0.4446, width: 1, height: 695 / 8100 };
    const close = filled(320, () => 1);
    const out = closerLook(first, close, crop, image);
    const rows = out.rows ?? out.size;
    const over = out.view ?? view;
    const across = (over.width * image.width) / out.size;
    const down = (over.height * image.height) / rows;
    expect(Math.max(across, down) / Math.min(across, down)).toBeLessThan(1.01);
    // As fine as the closer look's cells (1080 / 320 px), or as many as a
    // grid keeps.
    expect(Math.max(across, down)).toBeLessThan(3.4);
    expect(out.size * rows).toBeLessThanOrEqual(2048 * 2048);
  });

  it('spends its cells on the image, not on the view past its edges (RT-36)', () => {
    // A 1080 × 8100 image seen 4050 × 8100 (three quarters past its sides);
    // the large model's closer look at 1080 × 540 px of it.
    const image = { width: 1080, height: 8100 };
    const view = { x: -1.375, y: 0, width: 3.75, height: 1 };
    const first = { ...filled(1024, () => 0), view };
    const crop = { x: 0, y: 0.454, width: 1, height: 540 / 8100 };
    const close = filled(1024, () => 1);
    const out = closerLook(first, close, crop, image);
    const rows = out.rows ?? out.size;
    const at = out.view ?? view;
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.x + at.width).toBeLessThanOrEqual(1);
    // Fine enough that an 8 px row is several cells tall.
    const across = (at.width * image.width) / out.size;
    const down = (at.height * image.height) / rows;
    expect(Math.max(across, down)).toBeLessThan(1.6);
    expect(out.size * rows).toBeLessThanOrEqual(2048 * 2048);
  });
});
