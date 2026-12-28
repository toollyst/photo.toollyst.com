import { describe, expect, it } from 'vitest';

import { finish } from '../../src/selection/edging/plane';
import { Apart } from '../../src/warp/apart';
import { smoothField } from '../../src/warp/field';
import { type ReadBox, readSteps } from '../../src/warp/read';

/*
 * A person apart from what is behind them. The background is worked out
 * for any place, so what comes out where they were can be held against
 * what was there all along.
 */

type Paint = (x: number, y: number) => readonly [number, number, number];

const SIZE = 240;
const WHOLE: ReadBox = { left: 0, top: 0, right: SIZE, bottom: SIZE };
const HEAD = { x: 120, y: 110, r: 60 };
const SKIN = [226, 176, 150] as const;

/** A head, its edge soft over `soft` pixels, over a background. */
function pictureOf(behind: Paint, soft = 3) {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  const mask = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const far = Math.hypot(x + 0.5 - HEAD.x, y + 0.5 - HEAD.y);
      const a = Math.min(1, Math.max(0, (HEAD.r + soft / 2 - far) / soft));
      const was = behind(x, y);
      for (let c = 0; c < 3; c++) {
        pixels[i * 4 + c] = SKIN[c] * a + was[c] * (1 - a);
      }
      pixels[i * 4 + 3] = 255;
      mask[i] = Math.round(a * 255);
    }
  }
  return { pixels, mask, width: SIZE, height: SIZE, soft: 30, rim: 1 };
}

const apartOf = (on: ReturnType<typeof pictureOf>) => {
  const apart = finish(Apart.of(on));
  if (!apart) throw new Error('all one');
  return apart;
};

/** The head `by` as wide, about its middle, the picture behind it left. */
function slimmed(on: ReturnType<typeof pictureOf>, by: number) {
  const apart = apartOf(on);
  const field = smoothField(
    SIZE,
    SIZE,
    { left: 20, top: 10, right: 220, bottom: 210 },
    (q) => {
      const x = q.x - HEAD.x;
      const far = Math.hypot(x, q.y - HEAD.y);
      const t = Math.min(1, Math.max(0, (far - 80) / 20));
      const w = 1 - t * t * (3 - 2 * t);
      return { x: x * (1 / by - 1) * w, y: 0 };
    },
  );
  if (!field) throw new Error('no field');
  const alone = finish(apart.alone(WHOLE));
  const moved = new Uint8ClampedArray(alone.length);
  const size = { width: SIZE, height: SIZE };
  const part = { data: alone, left: 0, top: 0, wide: SIZE, high: SIZE };
  finish(readSteps(part, field, size, WHOLE, moved, { sharp: true }));
  finish(apart.over(WHOLE, moved));
  return moved;
}

/** Fine grain, the same each time. */
const grain = (x: number, y: number) => {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return (n - Math.floor(n) - 0.5) * 24;
};
const WALL: Paint = (x, y) => {
  const n = 120 + grain(x, y);
  return [n, n + 10, n + 20];
};

/** All that is behind the head. */
const plateOf = (on: ReturnType<typeof pictureOf>) => {
  const { pixels, ask } = apartOf(on).plate();
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) ask(x, y);
  return pixels;
};

describe('Apart', () => {
  it('is nothing for a picture of one alone, or see-through', () => {
    const on = pictureOf(WALL);
    expect(finish(Apart.of({ ...on, mask: on.mask.map(() => 0) }))).toBeNull();
    expect(
      finish(Apart.of({ ...on, mask: on.mask.map(() => 255) })),
    ).toBeNull();
    const clear = on.pixels.slice();
    clear[3] = 0;
    expect(finish(Apart.of({ ...on, pixels: clear }))).toBeNull();
  });

  it('is the picture again, to the pixel, when nothing moves', () => {
    const on = pictureOf(WALL, 14);
    const apart = apartOf(on);
    const alone = finish(apart.alone(WHOLE));
    finish(apart.over(WHOLE, alone));
    expect(alone).toEqual(on.pixels);
  });

  it('leaves every pixel past the person, and shows what is behind where they were', () => {
    const on = pictureOf(WALL);
    const out = slimmed(on, 0.85);
    let past = 0;
    let shown = 0;
    let off = 0;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        const far = Math.hypot(x + 0.5 - HEAD.x, y + 0.5 - HEAD.y);
        if (!on.mask[i]) {
          for (let c = 0; c < 4; c++) {
            expect(out[i * 4 + c]).toBe(on.pixels[i * 4 + c]);
          }
          past++;
          continue;
        }
        // Where the head was and is no more: its new rim is 0.85 as far.
        const now = Math.hypot((x + 0.5 - HEAD.x) / 0.85, y + 0.5 - HEAD.y);
        if (now < HEAD.r + 3 || far > HEAD.r) continue;
        shown++;
        off += Math.abs(out[i * 4] - 120);
        // The wall's grain, none of the skin.
        expect(Math.abs(out[i * 4] - 120)).toBeLessThan(26);
      }
    }
    expect(past).toBeGreaterThan(20000);
    expect(shown).toBeGreaterThan(200);
    // As grainy as the wall is (6 off its middle, evenly spread).
    expect(off / shown).toBeGreaterThan(4);
  });

  it('goes on with lines that run in under the person', () => {
    // Bars across, level with the head's middle: they meet its sides square.
    const bars: Paint = (_, y) =>
      Math.floor(y / 6) % 2 ? [40, 60, 80] : [200, 200, 190];
    const out = slimmed(pictureOf(bars), 0.8);
    let worst = 0;
    for (const x of [64, 67, 69, 171, 174, 177]) {
      for (let y = 100; y < 120; y++) {
        // Not on a bar's own edge, where a pixel is some of both.
        if (y % 6 === 0 || y % 6 === 5) continue;
        const i = (y * SIZE + x) * 4;
        worst = Math.max(worst, Math.abs(out[i] - bars(x, y)[0]));
      }
    }
    expect(worst).toBeLessThan(12);
  });

  it('goes on with them all round, aslant and along the outline too', () => {
    // Soft bars, a fifth as steep as they are long.
    const slant: Paint = (x, y) => {
      const n = 120 + 90 * Math.sin((x / 5 + y) * 0.35);
      return [n, n, n];
    };
    const on = pictureOf(slant);
    const plate = plateOf(on);
    const off: number[] = [];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        const far = Math.hypot(x + 0.5 - HEAD.x, y + 0.5 - HEAD.y);
        // As far in as anyone is ever slimmed.
        if (!on.mask[i] || far < HEAD.r * 0.7) continue;
        off.push(Math.abs(plate[i * 4] - slant(x, y)[0]));
      }
    }
    off.sort((a, b) => a - b);
    // A pixel off across them is 31.
    expect(off[Math.floor(off.length * 0.99)]).toBeLessThan(31);
  });

  it('takes the light round someone with them, where the mask has none of it', () => {
    // A bright rim outside of what the mask says: a sharpened edge.
    const on = pictureOf(() => [110, 110, 110], 1);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        const far = Math.hypot(x + 0.5 - HEAD.x, y + 0.5 - HEAD.y);
        if (!on.mask[i] && far < HEAD.r + 2.4) {
          on.pixels.fill(150, i * 4, i * 4 + 3);
        }
      }
    }
    const out = slimmed({ ...on, rim: 3 }, 0.8);
    // Level with the middle, where the rim was: the wall alone.
    for (const x of [58, 59, 60, 61, 62, 178, 179, 180, 181]) {
      const i = (110 * SIZE + x) * 4;
      expect(Math.abs(out[i] - 110)).toBeLessThan(4);
    }
  });

  it('is nothing of anyone else beside them', () => {
    // Someone in red stands against the right side.
    const beside: Paint = (x) => (x > 178 ? [200, 20, 20] : [110, 110, 110]);
    const on = pictureOf(beside);
    const out = slimmed(on, 0.85);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 190; x < SIZE; x++) {
        const i = (y * SIZE + x) * 4;
        expect(out[i]).toBe(on.pixels[i]);
      }
    }
  });

  it('has all that is behind the person on its plate', () => {
    const on = pictureOf(WALL);
    const plate = plateOf(on);
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (!on.mask[i]) continue;
      expect(Math.abs(plate[i * 4] - 120)).toBeLessThan(26);
    }
  });
});
