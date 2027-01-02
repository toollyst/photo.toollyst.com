import { describe, expect, it } from 'vitest';

import { lineUp } from '../../src/stack/align';
import { fillSides } from '../../src/stack/fusion';
import { ghostShares, type SmallShot } from '../../src/stack/ghosts';
import { bracketsOf, kindOf, readShots } from '../../src/stack/kind';
import { exposureFusion, focusStack } from '../../src/stack/merge';
import type { Layer } from '../../src/stack/pyramid';

const W = 240;
const H = 160;

/** A scene of boxes over soft light, 0–1, wherever it is looked at. */
const boxes = (() => {
  let seed = 3;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  return Array.from({ length: 900 }, () => ({
    x: next() * 640 - 200,
    y: next() * 360 - 100,
    w: 5 + next() * 24,
    h: 5 + next() * 24,
    v: next(),
  }));
})();
function sceneAt(x: number, y: number) {
  let v = 0.35 + 0.25 * Math.sin(x / 60) * Math.cos(y / 45);
  for (const box of boxes) {
    if (x >= box.x && y >= box.y && x < box.x + box.w && y < box.y + box.h) {
      v = box.v;
    }
  }
  return v * 0.6;
}

const picture = (at: (x: number, y: number) => number) => {
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) out[y * W + x] = at(x, y);
  return out;
};

const blurred = (from: Float32Array, radius: number) =>
  picture((x, y) => {
    let sum = 0;
    let count = 0;
    for (let j = -radius; j <= radius; j++) {
      for (let i = -radius; i <= radius; i++) {
        const px = Math.min(W - 1, Math.max(0, x + i));
        const py = Math.min(H - 1, Math.max(0, y + j));
        sum += from[py * W + px];
        count++;
      }
    }
    return sum / count;
  });

const colored = (gray: Float32Array): Layer => ({
  width: W,
  height: H,
  channels: 3,
  data: Float32Array.from({ length: W * H * 3 }, (_, i) =>
    Math.min(1, gray[Math.floor(i / 3)]),
  ),
});

const small = (gray: Float32Array): SmallShot => ({
  data: colored(gray).data,
  covered: new Uint8Array(W * H).fill(1),
});

const grayOf = (data: Float32Array) => ({ data, width: W, height: H });

describe('shots lined up one after another', () => {
  it('a bracket held by hand, dark to light', () => {
    const at = [-6, -3, 0, 4];
    const grays = at.map((dx, k) =>
      picture((x, y) =>
        Math.min(1, sceneAt(x + dx, y + dx / 2) * 2 ** (k - 1.5)),
      ),
    );
    lineUp(grays, 2, W, H).forEach((warp, k) => {
      // The scene's place in the reference is where that shot shows it.
      const x = warp[0] * 120 + warp[2] * 80 + warp[4];
      const y = warp[1] * 120 + warp[3] * 80 + warp[5];
      expect(Math.abs(x - (120 - at[k]))).toBeLessThan(0.35);
      expect(Math.abs(y - (80 - at[k] / 2))).toBeLessThan(0.35);
    });
  });

  it('a focus that moves over the scene moves nothing', () => {
    const sharp = picture(sceneAt);
    const soft = blurred(sharp, 6);
    // Sharp in a band that goes across, on a tripod.
    const grays = [40, 80, 120, 160, 200].map((middle) =>
      picture((x, y) =>
        Math.abs(x - middle) < 25 ? sharp[y * W + x] : soft[y * W + x],
      ),
    );
    for (const warp of lineUp(grays, 0, W, H, 'light')) {
      expect(Math.hypot(warp[4], warp[5])).toBeLessThan(0.3);
      expect(Math.abs(warp[0] - 1)).toBeLessThan(0.003);
    }
  });
});

describe('what moved between exposures', () => {
  const exposures = [0.35, 1, 2.6];
  /** Someone dark 24 wide at `x`, in a scene at an exposure (its lightest clipped). */
  const shots = [30, 100, 170].map((at, k) =>
    picture((x, y) => {
      const person = x >= at && x < at + 24 && y > 40 && y < 130;
      return Math.min(1, (person ? 0.08 : sceneAt(x, y) + 0.12) * exposures[k]);
    }),
  );
  const shares = ghostShares(shots.map(small), 1, W, H, 'medium');
  const mean = (map: Float32Array, x0: number, x1: number) => {
    let sum = 0;
    for (let y = 50; y < 120; y++) {
      for (let x = x0; x < x1; x++) sum += map[y * W + x];
    }
    return sum / (70 * (x1 - x0));
  };

  it('is left out of the shots that have it elsewhere, and nothing else is', () => {
    // Their own person, and where the reference's stands.
    expect(mean(shares[0], 34, 50)).toBeLessThan(0.25);
    expect(mean(shares[2], 174, 190)).toBeLessThan(0.25);
    expect(mean(shares[2], 104, 120)).toBeLessThan(0.25);
    expect(mean(shares[0], 200, 235)).toBeGreaterThan(0.9);
    expect(mean(shares[2], 0, 25)).toBeGreaterThan(0.9);
    expect(shares[1].every((v) => v === 1)).toBe(true);
  });

  it('shows once in the merge', () => {
    const layers = shots.map(colored);
    const plain = exposureFusion(layers);
    const once = exposureFusion(
      layers,
      undefined,
      shares.map((data) => ({ data, width: W, height: H })),
    );
    const light = (merged: Layer) => {
      let sum = 0;
      for (let y = 50; y < 120; y++) {
        for (let x = 106; x < 118; x++) sum += merged.data[(y * W + x) * 3];
      }
      return sum / (70 * 12);
    };
    // Whom the reference shows stands there whole, not seen through.
    expect(light(once)).toBeLessThan(0.16);
    expect(light(plain)).toBeGreaterThan(light(once) + 0.08);
  });
});

describe('a merge of shots that don’t reach as far', () => {
  it('has no dark sides where one ends', () => {
    const all = colored(picture(() => 0.5));
    // The second has nothing in its first columns and rows.
    const has = Uint8Array.from({ length: W * H }, (_, p) =>
      p % W > 30 && p > W * 20 ? 1 : 0,
    );
    const pixels = Uint32Array.from(has, (v) => (v ? 128 : 0));
    fillSides(pixels, has, W, H);
    const covered = [new Uint8Array(W * H).fill(1), has];
    const cut = {
      ...all,
      data: all.data.map((_, i) => pixels[Math.floor(i / 3)] / 255),
    };
    for (const merged of [
      focusStack([all, cut], covered),
      exposureFusion([all, cut], covered),
    ]) {
      let least = 1;
      for (const v of merged.data) least = Math.min(least, v);
      expect(least).toBeGreaterThan(0.49);
    }
  });
});

describe('what shots were taken for', () => {
  const sharp = picture(sceneAt);
  const soft = blurred(sharp, 5);
  const shot = (gray: Float32Array, stops: number | null = null) => ({
    gray: grayOf(gray),
    stops,
  });

  it('beside each other, a panorama, a little at a time too', () => {
    for (const step of [70, 18]) {
      const shots = Array.from({ length: 6 }, (_, k) =>
        shot(picture((x, y) => sceneAt(x + k * step, y))),
      );
      expect(kindOf(shots)).toBe('panorama');
    }
  });

  it('a bracket, by what the files say or by how light they are', () => {
    expect(kindOf([-1, 0, 1].map((stops) => shot(sharp, stops)))).toBe('hdr');
    expect(
      kindOf([0.4, 1, 1.6].map((gain) => shot(sharp.map((v) => v * gain)))),
    ).toBe('hdr');
  });

  it('a focus that moved, or the same again and again', () => {
    const focused = [40, 120, 200].map((middle) =>
      shot(
        picture((x, y) =>
          Math.abs(x - middle) < 45 ? sharp[y * W + x] : soft[y * W + x],
        ),
        0,
      ),
    );
    expect(kindOf(focused)).toBe('focus');
    expect(kindOf([sharp, sharp, sharp].map((gray) => shot(gray, 0)))).toBe(
      'stack',
    );
    // One of them shaken is no focus stack.
    expect(kindOf([sharp, soft, sharp].map((gray) => shot(gray, 0)))).toBe(
      'stack',
    );
  });

  /** A shot of the place `at` along, as light as `stops` make it. */
  const taken = (at: number, stops: number, isSaid = true) =>
    shot(
      picture((x, y) =>
        Math.min(1, (sceneAt(x + at, y) + 0.08) * 2 ** (stops / 2.2)),
      ),
      isSaid ? stops : null,
    );
  const steps = [0, -2, 2];
  const nine = (isSaid: boolean) =>
    [0, 90, 180].flatMap((at) =>
      steps.map((stops) => taken(at, stops, isSaid)),
    );
  const threes = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
  ];

  it('brackets of places beside each other, by what the files say or by how light they are', () => {
    for (const isSaid of [true, false]) {
      expect(readShots(nine(isSaid))).toMatchObject({
        kind: 'hdr-panorama',
        brackets: threes,
      });
    }
  });

  it('a bracket short of a shot is still its place’s', () => {
    const shots = nine(true).filter((_, k) => k !== 4);
    expect(bracketsOf(shots)).toEqual([
      [0, 1, 2],
      [3, 4],
      [5, 6, 7],
    ]);
  });

  it('a bracket taken twice, and a panorama whose light changed, are not that', () => {
    const twice = [...steps, ...steps].map((stops) => taken(0, stops));
    expect(readShots(twice)).toMatchObject({ kind: 'hdr', brackets: null });
    const sweep = [0, 70, 140, 210].map((at, k) => taken(at, k * 0.4));
    expect(readShots(sweep)).toMatchObject({
      kind: 'panorama',
      brackets: null,
    });
  });
});
