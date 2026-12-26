import { describe, expect, it } from 'vitest';

import {
  guidedUpright,
  lensCorrect,
  measureLines,
  NO_LENS,
  type Upright,
} from '../../src/filters/lens';
import { fromPlanes, toPlanes } from '../../src/filters/planes';
import { sha256 } from '../../src/models/fetch';

/*
 * A document that has Upright on (Auto, Horizon, Vertical, Full, Guided) is
 * measured as it is drawn. No button or tool turns those on any more
 * (docs/build/items/S-27.md), and what has them draws as it did, to the
 * byte: these are of the code before that.
 */

const [WIDTH, HEIGHT] = [320, 214];

/** A front that leans in and to the side, windows in it, sky over it. */
function front(): Uint8ClampedArray<ArrayBuffer> {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const [px, py] = [(x - WIDTH / 2) / 100, (y - HEIGHT / 2) / 100];
      const near = 1 + 0.18 * py - 0.07 * px;
      const [u, v] = [(px + 0.05 * py) / near, (py - 0.05 * px) / near];
      const window = Math.abs(((u + 9) % 0.4) - 0.2) < 0.1;
      const row = Math.abs(((v + 9) % 0.5) - 0.25) < 0.14;
      const i = (y * WIDTH + x) * 4;
      const color =
        v < -0.85
          ? [150, 190, 230]
          : Math.abs(u) > 1.35
            ? [90, 110, 80]
            : window && row
              ? [40, 50, 70]
              : [200, 170, 140];
      data.set([...color, 255], i);
    }
  }
  return data;
}

const GUIDES = [
  [0.2, 0.2, 0.26, 0.85],
  [0.8, 0.2, 0.72, 0.85],
  [0.2, 0.75, 0.75, 0.7],
] as const;

/** What it measures, and the bytes it draws. */
async function drawn(upright: Upright) {
  const data = front();
  const measured =
    upright === 'guided'
      ? guidedUpright(GUIDES, WIDTH, HEIGHT, 12)
      : measureLines(data, WIDTH, HEIGHT);
  const settings = { ...NO_LENS, upright, distortion: 12, vertical: -5 };
  const planes = toPlanes(data, WIDTH, HEIGHT, true);
  fromPlanes(lensCorrect(planes, settings, measured), data, true);
  const at = (n = 0) => n.toFixed(6);
  return [
    at(measured?.tilt),
    at(measured?.vertical),
    at(measured?.horizontal),
    (await sha256(new Uint8Array(data.buffer))).slice(0, 16),
  ];
}

describe('an Upright an old document has on', () => {
  it.each([
    ['auto', ['-0.500000', '-0.119964', '0.027783', 'e4fd91123b2542d3']],
    ['level', ['-0.500000', '-0.119964', '0.027783', 'efb243ff636a8e18']],
    ['vertical', ['-0.500000', '-0.119964', '0.027783', '9fa4d5879b31f2ed']],
    ['full', ['-0.500000', '-0.119964', '0.027783', 'c70075c560cce0e4']],
    ['guided', ['1.434149', '0.368661', '0.333665', 'ba762059b9fb1744']],
  ] as const)('draws as it did: %s', async (upright, was) => {
    expect(await drawn(upright)).toEqual(was);
  });
});
