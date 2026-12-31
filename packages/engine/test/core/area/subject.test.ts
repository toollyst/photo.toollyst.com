import { describe, expect, it } from 'vitest';

import {
  closerLook,
  closeTiles,
  contactShadow,
  frameAround,
  lookAgainAt,
  MOST_TILES,
  type SubjectGrid,
  type SubjectLook,
  seeSubject,
  subjectAlphas,
  subjectAt,
  subjectBox,
} from '../../../src/core/area/subject';
import type { Rect, Size } from '../../../src/core/types';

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

  it('keeps a straight edge on a fine grid: a full row is the subject, not a speck', () => {
    // BiRefNet's 1024 cells: an edge row is under 0.1% of a tall subject,
    // and was cut off (a box 2 rows short, its contact shadow gone).
    expect(subjectBox(grid(1024, 0, 0, 512, 1024))).toEqual({
      x: 0,
      y: 0,
      width: 0.5,
      height: 1,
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

describe('a closer look in tiles, its cells about a pixel (RT-36)', () => {
  /** The longer side of a tile's cells in the image's pixels, as the model sees it. */
  const cellOf = (area: Rect, image: Size, size: number) =>
    Math.max(area.width * image.width, area.height * image.height) / size;

  it('needs none when one look sees about a pixel a cell', () => {
    const image = { width: 4000, height: 3000 };
    // 1200 × 900 px at the large model: 1.17 px cells.
    const crop = { x: 0.3, y: 0.3, width: 0.3, height: 0.3 };
    expect(closeTiles(crop, image, 1024)).toEqual([]);
  });

  it('splits a band of a long canvas so the small model sees it about a pixel a cell, in at most MOST_TILES runs', () => {
    // The 1080 × 690 px band the closer look takes on a 1080 × 8100 canvas.
    const image = { width: 1080, height: 8100 };
    const crop = { x: 0, y: 0.444, width: 1, height: 690 / 8100 };
    const tiles = closeTiles(crop, image, 320);
    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles.length).toBeLessThanOrEqual(MOST_TILES);
    for (const { area } of tiles) {
      // Inside the crop, each far finer than one look's 3.4 px.
      expect(area.x).toBeGreaterThanOrEqual(crop.x - 1e-9);
      expect(area.y).toBeGreaterThanOrEqual(crop.y - 1e-9);
      expect(area.x + area.width).toBeLessThanOrEqual(
        crop.x + crop.width + 1e-9,
      );
      expect(area.y + area.height).toBeLessThanOrEqual(
        crop.y + crop.height + 1e-9,
      );
      expect(cellOf(area, image, 320)).toBeLessThan(1.3);
    }
  });

  it('takes the fewest tiles that reach about a pixel a cell', () => {
    // 2000 × 1500 px at the large model: two or three tiles side by side
    // still see 1.46 px a cell down, four (two by two) 1.04 px.
    const image = { width: 4000, height: 3000 };
    const crop = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
    const tiles = closeTiles(crop, image, 1024);
    expect(tiles).toHaveLength(4);
    for (const { area } of tiles) {
      expect(cellOf(area, image, 1024)).toBeLessThanOrEqual(1.25);
    }
  });

  it('never takes more than MOST_TILES, however large the crop', () => {
    const image = { width: 20000, height: 15000 };
    const crop = { x: 0.1, y: 0.1, width: 0.7, height: 0.7 };
    const tiles = closeTiles(crop, image, 320);
    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles.length).toBeLessThanOrEqual(MOST_TILES);
  });

  it('covers the crop inside the image, neighbours overlapping where they fade', () => {
    // A crop reaching past the image's top: the tiles stay on the image.
    const image = { width: 1080, height: 8100 };
    const crop = { x: -0.1, y: -0.01, width: 1.2, height: 0.09 };
    const tiles = closeTiles(crop, image, 320);
    expect(tiles.length).toBeGreaterThan(1);
    // Every point of the crop's part of the image is in a tile; their
    // weights there come to 1, so no seam shows.
    const weightAt = (u: number, v: number) =>
      tiles.reduce((sum, { area, fade }) => {
        const side = (d: number, f: number) =>
          f > 0 ? Math.min(1, Math.max(0, d / f)) : d >= 0 ? 1 : 0;
        return (
          sum +
          side(u - area.x, fade.left) *
            side(area.x + area.width - u, fade.right) *
            side(v - area.y, fade.top) *
            side(area.y + area.height - v, fade.bottom)
        );
      }, 0);
    for (let u = 0.001; u < 1; u += 0.013) {
      for (let v = 0.0005; v < 0.08; v += 0.0011) {
        expect(weightAt(u, v)).toBeCloseTo(1, 9);
      }
    }
    for (const { area, fade } of tiles) {
      expect(area.x).toBeGreaterThanOrEqual(0);
      expect(area.y).toBeGreaterThanOrEqual(0);
      // A side fades only where a neighbour takes over.
      expect(fade.left > 0).toBe(area.x > 1e-9);
      expect(fade.top > 0).toBe(area.y > 1e-9);
    }
  });

  it('joins tiles that answer differently without a step, within what the look over all of them found', () => {
    // A square image; the first look and the close one over all of it
    // unsure (0.5) everywhere; two tiles side by side, the left answering
    // 0, the right 1.
    const filledGrid = (size: number, value: number) => ({
      size,
      data: new Float32Array(size * size).fill(value),
    });
    const image = { width: 1000, height: 1000 };
    const crop = { x: 0, y: 0, width: 1, height: 1 };
    const fade = 0.1;
    const tiles = [
      {
        area: { x: 0, y: 0, width: 0.55, height: 1 },
        fade: { left: 0, top: 0, right: fade, bottom: 0 },
        view: { x: 0, y: 0, width: 0.55, height: 1 },
        grid: filledGrid(16, 0),
      },
      {
        area: { x: 0.45, y: 0, width: 0.55, height: 1 },
        fade: { left: fade, top: 0, right: 0, bottom: 0 },
        view: { x: 0.45, y: 0, width: 0.55, height: 1 },
        grid: filledGrid(16, 1),
      },
    ];
    const out = closerLook(
      filledGrid(16, 0.5),
      filledGrid(16, 0.5),
      crop,
      image,
      tiles,
    );
    // Clamped to what the close look found round there: 0.5.
    expect(subjectAt(out, 0.2, 0.5)).toBeCloseTo(0.5, 5);
    const sure = closerLook(
      filledGrid(16, 0.5),
      // The close look unsure on the left, sure of the subject on the right.
      {
        size: 16,
        data: Float32Array.from({ length: 256 }, (_, i) =>
          i % 16 < 8 ? 0.5 : 1,
        ),
      },
      crop,
      image,
      [
        { ...tiles[0], grid: filledGrid(16, 0) },
        // A tile seeing no subject where the look over all was sure of it.
        { ...tiles[1], grid: filledGrid(16, 0) },
      ],
    );
    expect(subjectAt(sure, 0.95, 0.5)).toBeGreaterThan(0.99);
    // Across the overlap of two tiles seen about a pixel a cell, the mask
    // changes by little from pixel to pixel (the close look found both
    // round there).
    const free = closerLook(
      filledGrid(16, 0.5),
      { size: 4, data: Float32Array.from({ length: 16 }, (_, i) => i % 2) },
      crop,
      image,
      [
        { ...tiles[0], grid: filledGrid(512, 0) },
        { ...tiles[1], grid: filledGrid(512, 1) },
      ],
    );
    expect(subjectAt(free, 0.2, 0.5)).toBeCloseTo(0, 5);
    expect(subjectAt(free, 0.8, 0.5)).toBeCloseTo(1, 5);
    let step = 0;
    for (let x = 400; x < 600; x++) {
      step = Math.max(
        step,
        Math.abs(
          subjectAt(free, (x + 1.5) / 1000, 0.5) -
            subjectAt(free, (x + 0.5) / 1000, 0.5),
        ),
      );
    }
    expect(step).toBeLessThan(0.05);
  });
});

/**
 * A stand-in for a subject model with a `size` square input, as the E2E
 * one (test-e2e/engine/models/subject-model.ts): a cell is subject where what it
 * is shown is red. Drawn down to its square, a cell is the average of the
 * picture under it; standardised as ImageNet's, a mix of red (#c02020) and
 * white reads red while its green is under the mean (0.456), so while red
 * covers more than 62% of it. Past the picture there is nothing (clear:
 * black). `seen.runs` counts its looks.
 */
function standInModel(image: Size, reds: Rect[], size: number) {
  const overlap = (a0: number, a1: number, b0: number, b1: number) =>
    Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  const seen = { runs: 0 };
  const look: SubjectLook = async (view) => {
    seen.runs++;
    const data = new Float32Array(size * size);
    const across = (view.width * image.width) / size;
    const down = (view.height * image.height) / size;
    for (let y = 0; y < size; y++) {
      const top = view.y * image.height + y * down;
      for (let x = 0; x < size; x++) {
        const left = view.x * image.width + x * across;
        let red = 0;
        for (const r of reds) {
          red +=
            overlap(left, left + across, r.x, r.x + r.width) *
            overlap(top, top + down, r.y, r.y + r.height);
        }
        data[y * size + x] = red / (across * down) > 0.62 ? 1 : 0;
      }
    }
    return { size, data };
  };
  return { look, seen };
}

describe('the subject of a long canvas, seen by either model (RT-36)', () => {
  // As reported: a 1080 × 8100 canvas. Across most of its width, a red
  // block, then twelve 8 px rows, red and white in turn.
  const image = { width: 1080, height: 8100 };
  const across = (y: number, height: number) => ({
    x: 0.05 * image.width,
    y,
    width: 0.9 * image.width,
    height,
  });
  const reds = [
    across(3800, 200),
    ...Array.from({ length: 6 }, (_, k) => across(4000 + k * 16, 8)),
  ];

  /** Rows whose middle four pixels, along them, are not all in (red) or all out (white). */
  const wrongRows = (mask: SubjectGrid) =>
    Array.from({ length: 12 }, (_, row) => {
      let least = 1;
      let most = 0;
      for (let y = 4000 + row * 8 + 2; y < 4000 + row * 8 + 6; y++) {
        for (let x = 0.1 * image.width; x < 0.9 * image.width; x += 7) {
          const value = subjectAt(
            mask,
            (x + 0.5) / image.width,
            (y + 0.5) / image.height,
          );
          least = Math.min(least, value);
          most = Math.max(most, value);
        }
      }
      return { row, least, most };
    }).filter(({ row, least, most }) =>
      row % 2 === 0 ? least < 0.97 : most > 0.03,
    );

  it('keeps every thin row with the small model: red rows in, white rows out', async () => {
    const { look, seen } = standInModel(image, reds, 320);
    const mask = await seeSubject(image, look, 2);
    expect(wrongRows(mask)).toEqual([]);
    expect(seen.runs).toBeLessThanOrEqual(8);
  });

  it('keeps them with the large model too, in fewer looks', async () => {
    const { look, seen } = standInModel(image, reds, 1024);
    const mask = await seeSubject(image, look, 2);
    expect(wrongRows(mask)).toEqual([]);
    expect(seen.runs).toBeLessThanOrEqual(4);
  });
});

describe('the subject at each pixel (the GPU engine’s mask)', () => {
  it('is the grid read between its cells at each pixel’s middle, as subjectAt reads it', () => {
    const mask = grid(8, 2, 1, 5, 6);
    const alphas = subjectAlphas(mask, 20, 13);
    for (const [x, y] of [
      [0, 0],
      [5, 3],
      [7, 12],
      [19, 6],
    ]) {
      expect(alphas[y * 20 + x]).toBeCloseTo(
        subjectAt(mask, (x + 0.5) / 20, (y + 0.5) / 13),
        6,
      );
    }
    // Between levels: nothing rounded.
    expect(
      [...alphas].some((a) => a > 0.01 && a < 0.99 && (a * 255) % 1 > 0.01),
    ).toBe(true);
  });

  it('is nothing past the view a long picture was seen in', () => {
    const mask = {
      ...grid(4, 0, 0, 4, 4),
      view: { x: 0.25, y: 0, width: 0.5, height: 1 },
    };
    const alphas = subjectAlphas(mask, 16, 4);
    expect(alphas[16 + 1]).toBe(0);
    expect(alphas[16 + 8]).toBe(1);
    expect(alphas[16 + 14]).toBe(0);
  });

  it('takes a closer look’s cells on the whole pixels inside its part', () => {
    const detail = {
      size: 4,
      rows: 4,
      data: new Float32Array(16).fill(0.25),
      area: { x: 0.26, y: 0.26, width: 0.5, height: 0.5 },
    };
    const alphas = subjectAlphas({ ...grid(4, 0, 0, 4, 4), detail }, 10, 10);
    // Pixels 2 and 7 are only partly inside (2.6–7.6 px): the grid's.
    expect(alphas[5 * 10 + 2]).toBe(1);
    expect(alphas[5 * 10 + 3]).toBeCloseTo(0.25, 6);
    expect(alphas[5 * 10 + 6]).toBeCloseTo(0.25, 6);
    expect(alphas[5 * 10 + 7]).toBe(1);
  });
});
