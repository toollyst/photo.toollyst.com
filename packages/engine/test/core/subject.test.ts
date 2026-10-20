import { describe, expect, it } from 'vitest';

import { contactShadow, frameAround, subjectBox } from '../../src/core/subject';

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
