import { describe, expect, it } from 'vitest';

import { LiveStroke } from '../../src/brush/live';
import { paintedStroke } from '../../src/brush/paint';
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
  'a taper': { fade: 30, minSize: 10, follow: true, roundness: 30 },
};

/** The picture a stroke drawn a few points at a time leaves. */
function drawn(brush: Brush) {
  const live = new LiveStroke(WIDTH, HEIGHT, 4);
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
    const brush = { wetEdges: true, hardness: 80 };
    expect(furthest(drawn(brush).picture, whole(brush))).toBeLessThan(0.02);
  });

  it('works over the end of it alone, not all of it at every point', () => {
    const { touched } = drawn({ hardness: 60 });
    expect(touched).toBeLessThan(WIDTH * HEIGHT * 6);
  });
});
