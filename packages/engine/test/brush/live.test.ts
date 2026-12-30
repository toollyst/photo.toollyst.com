import { describe, expect, it } from 'vitest';

import { strokeDabs } from '../../src/brush/dabs';
import { LiveMix, LiveStroke } from '../../src/brush/live';
import { mixDabs } from '../../src/brush/mixer';
import { type Box, paintedStroke } from '../../src/brush/paint';
import type { Brush, Stroke } from '../../src/core/types';

const WIDTH = 240;
const HEIGHT = 160;

/** A hand's way: an arc that crosses itself, unevenly spaced, pressed harder and lighter. */
const way = Array.from({ length: 40 }, (_, i) => {
  const t = (i + (i % 3) * 0.3) / 40;
  return [
    0.5 + 0.35 * Math.cos(t * 9) * (0.6 + t * 0.4),
    0.5 + 0.35 * Math.sin(t * 7),
  ];
});

const strokeOf = (count: number, brush: Brush): Stroke => ({
  erase: false,
  size: 12,
  color: '#c04020',
  points: way.slice(0, count).flat(),
  pressure: way.slice(0, count).map((_, i) => 0.4 + 0.6 * Math.sin(i / 7) ** 2),
  tilt: way.slice(0, count).flatMap((_, i) => [Math.cos(i / 9), i / 60]),
  brush,
});

const BRUSHES: Record<string, Brush> = {
  round: { hardness: 60 },
  'low flow, close dabs': { flow: 20, spacing: 6, hardness: 0, opacity: 70 },
  'a pen, smoothed': {
    pressureSize: true,
    pressureOpacity: true,
    smoothing: 80,
  },
  'chances of every kind': {
    sizeJitter: 60,
    angleJitter: 50,
    roundness: 40,
    scatter: 120,
    count: 3,
    hueJitter: 40,
    flowJitter: 30,
    flipXJitter: true,
  },
  texture: { texture: 'canvas', textureDepth: 70, textureScale: 4 },
  'texture in each tip': {
    texture: 'noise',
    textureEachTip: true,
    textureDepth: 80,
    textureDepthJitter: 60,
  },
  'dual tips': { dual: true, dualSize: 40, dualScatter: 80, dualSpacing: 60 },
  pattern: { pattern: 'dots', patternSize: 6 },
  noise: { noise: true, hardness: 20 },
  'thin at both ends': { taperIn: 150, taperOut: 400, spacing: 8 },
  'a leaning pen': { tilt: 80, roundness: 70, spacing: 10 },
  'a taper': { fade: 30, minSize: 10, follow: true, roundness: 30 },
};

const WET: Brush = { wetEdges: true, hardness: 80 };

/** The picture a stroke drawn a few points at a time leaves. */
function drawn(brush: Brush, within?: Box) {
  const live = new LiveStroke(WIDTH, HEIGHT, 4, within);
  const picture = new Float32Array(WIDTH * HEIGHT * 4);
  let touched = 0;
  for (let count = 1; count <= way.length; count += count % 4 ? 1 : 3) {
    const at = Math.min(count, way.length);
    const piece = live.next(strokeOf(at, brush));
    if (!piece) continue;
    touched += piece.width * piece.height;
    for (let y = 0; y < piece.height; y++) {
      picture.set(
        piece.data.subarray(y * piece.width * 4, (y + 1) * piece.width * 4),
        ((piece.y + y) * WIDTH + piece.x) * 4,
      );
    }
  }
  const last = live.next(strokeOf(way.length, brush));
  if (last) {
    for (let y = 0; y < last.height; y++) {
      picture.set(
        last.data.subarray(y * last.width * 4, (y + 1) * last.width * 4),
        ((last.y + y) * WIDTH + last.x) * 4,
      );
    }
  }
  return { picture, touched };
}

/** The same, of the stroke painted at once. */
function whole(brush: Brush) {
  const picture = new Float32Array(WIDTH * HEIGHT * 4);
  const painted = paintedStroke(strokeOf(way.length, brush), WIDTH, HEIGHT, 4);
  if (!painted) throw new Error('nothing painted');
  for (let y = 0; y < painted.height; y++) {
    picture.set(
      painted.data.subarray(y * painted.width * 4, (y + 1) * painted.width * 4),
      ((painted.y + y) * WIDTH + painted.x) * 4,
    );
  }
  return picture;
}

const furthest = (a: Float32Array, b: Float32Array) => {
  let most = 0;
  for (let i = 0; i < a.length; i++)
    most = Math.max(most, Math.abs(a[i] - b[i]));
  return most;
};

describe('a stroke painted as it is drawn', () => {
  for (const [name, brush] of Object.entries(BRUSHES)) {
    it(`is the one painted at once: ${name}`, () => {
      expect(furthest(drawn(brush).picture, whole(brush))).toBe(0);
    });
  }

  it('is it with wet edges too, to what an eye could tell', () => {
    expect(furthest(drawn(WET).picture, whole(WET))).toBeLessThan(0.02);
  });

  it('paints only the part that is wanted, the same there', () => {
    const within = { x: 60, y: 30, width: 100, height: 90 };
    for (const brush of [BRUSHES.round, BRUSHES['dual tips'], WET]) {
      const [part, all] = [drawn(brush, within).picture, whole(brush)];
      let [most, past] = [0, 0];
      for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
          const a = (y * WIDTH + x) * 4 + 3;
          const isIn = x >= 60 && x < 160 && y >= 30 && y < 120;
          if (isIn) most = Math.max(most, Math.abs(part[a] - all[a]));
          else past = Math.max(past, part[a]);
        }
      }
      expect(past).toBe(0);
      expect(most).toBeLessThan(brush === WET ? 0.02 : 1e-9);
    }
  });

  it('works over the end of it alone, not all of it at every point', () => {
    const { touched } = drawn({ hardness: 60 });
    expect(touched).toBeLessThan(WIDTH * HEIGHT * 6);
  });
});

describe('a mixer brush as it is drawn', () => {
  const brush: Brush = { mixer: true, wet: 70, load: 40, mix: 60, spacing: 15 };
  const all = { x: 0, y: 0, width: WIDTH, height: HEIGHT };
  /** Red to the left, blue to the right. */
  const under = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    under.set(i % WIDTH < 120 ? [220, 30, 30, 255] : [20, 40, 230, 255], i * 4);
  }

  it('lays what it lays painted at once, and carries as much on', () => {
    const live = new LiveMix(WIDTH, HEIGHT, 2, all, under);
    const drawn = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
    for (let count = 1; count <= way.length; count += 2) {
      const piece = live.next(strokeOf(count, brush));
      if (!piece) continue;
      for (let y = 0; y < piece.height; y++) {
        const at = y * piece.width * 4;
        drawn.set(
          (piece.data as Uint8ClampedArray).subarray(at, at + piece.width * 4),
          ((piece.y + y) * WIDTH + piece.x) * 4,
        );
      }
    }
    const whole = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
    const stroke = strokeOf(39, brush);
    const picked = mixDabs(
      { ...all, side: HEIGHT, layer: whole, under },
      strokeDabs(stroke, WIDTH, HEIGHT, 2),
      stroke,
    );
    expect(drawn).toEqual(whole);
    expect(live.carries).toEqual(picked);
  });
});
