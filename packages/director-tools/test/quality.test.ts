import { describe, expect, test } from 'vitest';

import { blankCanvas, qualityOf } from '../src/check/quality';

const W = 128;
const H = 96;

/** A picture painted pixel by pixel. */
function picture(color: (x: number, y: number) => number[]) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      data.set([...color(x, y), 255], (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
}

/** Sky above row 48, a roof below, with a soft edge of `soft` pixels. */
const edge = (sky: number[], roof: number[], soft = 3, rim?: number[]) =>
  picture((x, y) => {
    const t = Math.max(0, Math.min(1, (y - 48 + soft / 2) / soft));
    const mixed = sky.map((c, i) => c + (roof[i] - c) * t);
    // A rim of another color in the soft edge.
    if (rim && t > 0 && t < 1 && x < 64) return rim;
    return mixed;
  });

/** Fine stripes of lightness `by` over a color: texture. */
const textured = (color: number[], by: number) =>
  picture((x, y) => color.map((c) => c + ((x + y) % 2 ? by : -by)));

describe('quality', () => {
  test('a rim of the old sky along an edge the photo had is a halo, where it is', () => {
    const photo = edge([230, 230, 235], [60, 40, 30]);
    const clean = edge([40, 90, 200], [60, 40, 30]);
    expect(qualityOf(clean, photo).halo).toEqual([]);
    const fringed = edge([40, 90, 200], [60, 40, 30], 3, [235, 235, 240]);
    const { halo } = qualityOf(fringed, photo);
    expect(halo).toHaveLength(1);
    // On the left half, about the edge.
    expect(halo[0].area.x).toBe(0);
    expect(halo[0].area.x + halo[0].area.width).toBeLessThanOrEqual(0.55);
    expect(halo[0].area.y).toBeLessThan(0.5);
    expect(halo[0].area.y + halo[0].area.height).toBeGreaterThan(0.5);
    expect(halo[0].amount).toBeGreaterThan(10);
  });

  test('an edge the photo did not have is meant, not a halo', () => {
    const photo = picture(() => [120, 120, 120]);
    const outlined = edge([250, 250, 250], [20, 20, 20], 3, [255, 0, 0]);
    expect(qualityOf(outlined, photo).halo).toEqual([]);
  });

  test('a dark photo brightened keeps the fringes it had: not a halo', () => {
    // A night photo's soft edge with the faint off-color rim cameras leave.
    const night = edge([22, 30, 34], [4, 6, 9], 3, [30, 22, 38]);
    // The same, lifted out of the dark: every color some times brighter.
    const lift = (c: number[]) =>
      c.map((v) => 255 * Math.min(1, ((v / 255) ** 2.2 * 9) ** (1 / 2.2)));
    const lifted = edge(
      lift([22, 30, 34]),
      lift([4, 6, 9]),
      3,
      lift([30, 22, 38]),
    );
    expect(qualityOf(lifted, night).halo).toEqual([]);
    // A rim it did not have still is one.
    const clean = edge([22, 30, 34], [4, 6, 9]);
    const rimmed = edge(
      lift([22, 30, 34]),
      lift([4, 6, 9]),
      3,
      [200, 200, 210],
    );
    expect(qualityOf(rimmed, clean).halo).not.toEqual([]);
  });

  test('fine ridges the photo had, lifted and reshaped, are texture, not halos', () => {
    // A corrugated shutter at night: a ridge every 4 pixels, faintly tinted.
    const ridges = (profile: number[][]) =>
      picture((x, y) => profile[(x + y) % 4]);
    const night = ridges([
      [10, 30, 28],
      [24, 52, 46],
      [40, 70, 66],
      [18, 40, 36],
    ]);
    // Lifted out of the dark, with the ridges' shape changed (denoised, toned).
    const lifted = ridges([
      [30, 64, 58],
      [70, 120, 104],
      [96, 140, 136],
      [36, 84, 70],
    ]);
    expect(qualityOf(lifted, night).halo).toEqual([]);
  });

  test('a slight overshoot of a crisp edge is not a halo; a rim past it is', () => {
    const light = [200, 200, 205];
    const dark = [70, 60, 55];
    // A hard edge at row 48, overshot by `by` of its step either side.
    const overshot = (by: number, rows: number) =>
      picture((_x, y) => {
        const side = y < 48 ? light : dark;
        const near = y < 48 ? 48 - y <= rows : y - 47 <= rows;
        const away = y < 48 ? 1 : -1;
        return side.map((c, i) =>
          near ? c + away * by * (light[i] - dark[i]) : c,
        );
      });
    const photo = overshot(0, 0);
    expect(qualityOf(overshot(0.12, 1), photo).halo).toEqual([]);
    expect(qualityOf(overshot(0.5, 2), photo).halo).not.toEqual([]);
  });

  test('texture lost with the color kept is flattened; a new color is not', () => {
    const photo = textured([180, 140, 120], 20);
    const smooth = picture(() => [180, 140, 120]);
    const { flattened } = qualityOf(smooth, photo);
    expect(flattened).toHaveLength(1);
    expect(flattened[0].area).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(flattened[0].amount).toBeLessThan(10);
    // Kept: nothing lost.
    expect(qualityOf(textured([180, 140, 120], 18), photo).flattened).toEqual(
      [],
    );
    // A new sky is new, not a smoothed one.
    const blue = picture(() => [40, 90, 200]);
    expect(qualityOf(blue, photo).flattened).toEqual([]);
    // A flat photo had nothing to lose.
    expect(qualityOf(smooth, smooth).flattened).toEqual([]);
  });

  test('a soft seam where a change stops in an even part of the photo is said; a crisp one, a shadow or a real edge is not', () => {
    const grey = [200, 202, 205];
    const purple = [70, 40, 110];
    const photo = picture(() => grey);
    // The new color over the top, fading out over rows `from` to `to`.
    const changed = (to: number[], from: number, until: number) =>
      picture((_x, y) => {
        const t = Math.max(0, Math.min(1, (y - from) / (until - from)));
        return to.map((c, i) => c + (grey[i] - c) * t);
      });
    const { seam } = qualityOf(changed(purple, 36, 60), photo);
    expect(seam).toHaveLength(1);
    // As wide as a fifth of the picture, too.
    expect(qualityOf(changed(purple, 30, 66), photo).seam).toHaveLength(1);
    // And when the rest is tinted too, as a new sky's light tints the land.
    const tinted = picture((_x, y) => {
      const t = Math.max(0, Math.min(1, (y - 36) / 24));
      const rest = [150, 148, 165];
      return purple.map((c, i) => c + (rest[i] - c) * t);
    });
    expect(qualityOf(tinted, photo).seam).toHaveLength(1);
    expect(seam[0].area.width).toBe(1);
    expect(seam[0].area.y).toBeLessThan(36 / H);
    expect(seam[0].area.y + seam[0].area.height).toBeGreaterThan(60 / H);
    // A crisp edge (a shape, a letter) is meant.
    expect(qualityOf(changed(purple, 47, 48), photo).seam).toEqual([]);
    // A soft shadow only darkens: its color is the photo's.
    expect(qualityOf(changed([120, 121, 123], 36, 60), photo).seam).toEqual([]);
    // Where the photo had an edge the change may stop softly.
    const horizon = picture((_x, y) => (y < 48 ? grey : [90, 95, 100]));
    const sky = picture((_x, y) => {
      const t = Math.max(0, Math.min(1, (y - 40) / 16));
      const below = y < 48 ? grey : [90, 95, 100];
      return purple.map((c, i) => c + (below[i] - c) * t);
    });
    expect(qualityOf(sky, horizon).seam).toEqual([]);
  });

  test('a blank canvas is one color; a photo, however even, is not', () => {
    expect(blankCanvas(picture(() => [216, 208, 196]))).toBe(true);
    expect(blankCanvas(textured([200, 202, 205], 1))).toBe(false);
    expect(blankCanvas(edge([230, 230, 235], [60, 40, 30]))).toBe(false);
    // Transparent pixels don't count.
    const clear = picture(() => [216, 208, 196]);
    clear.data.fill(0, 0, 4 * W);
    expect(blankCanvas(clear)).toBe(true);
  });

  test('pictures of other sizes say nothing', () => {
    const small = { width: 4, height: 4, data: new Uint8ClampedArray(64) };
    expect(qualityOf(small, edge([0, 0, 0], [255, 255, 255]))).toEqual({
      halo: [],
      flattened: [],
      seam: [],
    });
  });
});
