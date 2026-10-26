import { describe, expect, it } from 'vitest';

import { features, matchFeatures } from '../../src/stack/features';
import {
  applyH,
  fitHomography,
  invertH,
  multiplyH,
  ransac,
} from '../../src/stack/homography';
import {
  evenOut,
  focalOf,
  fromCylinder,
  largestBox,
  type Pixels,
  planPanorama,
  planSteps,
  stitch,
  toCylinder,
} from '../../src/stack/panorama';

/** A scene of overlapping gray boxes: corners everywhere, the same every run. */
function scene(width: number, height: number): Float32Array {
  const out = new Float32Array(width * height).fill(0.5);
  let seed = 7;
  const next = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let k = 0; k < (width * height) / 150; k++) {
    const w = 4 + next() * 22;
    const h = 4 + next() * 22;
    const x0 = Math.floor(next() * width);
    const y0 = Math.floor(next() * height);
    const v = next();
    for (let y = y0; y < Math.min(height, y0 + h); y++) {
      for (let x = x0; x < Math.min(width, x0 + w); x++) out[y * width + x] = v;
    }
  }
  return out;
}

const cut = (
  all: Float32Array,
  width: number,
  from: number,
  w: number,
  h: number,
  gain = 1,
) => {
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++)
      data[y * w + x] = all[y * width + from + x] * gain;
  }
  return { data, width: w, height: h };
};

const pixelsOf = (gray: {
  data: Float32Array;
  width: number;
  height: number;
}): Pixels => {
  const data = new Uint8ClampedArray(gray.width * gray.height * 4);
  gray.data.forEach((v, p) => {
    data.set([v * 255, v * 255, v * 255, 255], p * 4);
  });
  return { data, width: gray.width, height: gray.height };
};

describe('homographies', () => {
  it('fits one to four or more points and inverts it', () => {
    const h = [1.1, 0.05, 20, -0.03, 0.95, 8, 0.0004, -0.0002, 1];
    const matches = [
      [0, 0],
      [100, 0],
      [100, 80],
      [0, 80],
      [50, 40],
    ].map(([ax, ay]) => {
      const [bx, by] = applyH(h, ax, ay);
      return { ax, ay, bx, by };
    });
    const fit = fitHomography(matches) as number[];
    fit.forEach((value, k) => {
      expect(value).toBeCloseTo(h[k], 4);
    });
    const round = multiplyH(fit, invertH(fit) as number[]);
    expect(round[0]).toBeCloseTo(1, 6);
    expect(round[1]).toBeCloseTo(0, 6);
  });

  it('ransac keeps to the points that agree', () => {
    const good = Array.from({ length: 40 }, (_, k) => {
      const ax = (k * 37) % 200;
      const ay = (k * 53) % 150;
      return { ax, ay, bx: ax + 30, by: ay - 5 };
    });
    const bad = Array.from({ length: 15 }, (_, k) => ({
      ax: k * 9,
      ay: k * 7,
      bx: 200 - k * 11,
      by: k * 3,
    }));
    const fit = ransac([...good, ...bad], 'homography');
    expect(fit?.inliers.length).toBe(40);
    const [x, y] = applyH(fit?.h as number[], 10, 10);
    expect(x).toBeCloseTo(40, 3);
    expect(y).toBeCloseTo(5, 3);
  });
});

describe('features', () => {
  it('match the same place in two overlapping shots', () => {
    const all = scene(400, 200);
    const a = cut(all, 400, 0, 260, 200);
    const b = cut(all, 400, 140, 260, 200);
    const matches = matchFeatures(features(a), features(b));
    const right = matches.filter(
      (m) => Math.abs(m.ax - m.bx - 140) < 1.5 && Math.abs(m.ay - m.by) < 1.5,
    );
    expect(right.length).toBeGreaterThan(20);
    expect(right.length / matches.length).toBeGreaterThan(0.6);
  });
});

describe('the cylinder and the lens', () => {
  it('goes round the cylinder and back', () => {
    const size = { width: 400, height: 300 };
    const [u, v] = toCylinder(350, 40, size, 320);
    const [x, y] = fromCylinder(u, v, size, 320) as number[];
    expect(x).toBeCloseTo(350, 6);
    expect(y).toBeCloseTo(40, 6);
  });

  it('reads the focal length off a camera turning on the spot', () => {
    const f = 500;
    const turn = 0.3;
    const tilt = 0.05;
    // K R K⁻¹, R a turn about y then a tilt about x.
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const r = multiplyH(
      [1, 0, 0, 0, ct, -st, 0, st, ct],
      [c, 0, s, 0, 1, 0, -s, 0, c],
    );
    const h = multiplyH(
      [f, 0, 0, 0, f, 0, 0, 0, 1],
      multiplyH(r, [1 / f, 0, 0, 0, 1 / f, 0, 0, 0, 1]),
    );
    expect(focalOf(h.map((v) => v / h[8]))).toBeCloseTo(f, -1);
  });
});

describe('stitching', () => {
  it('finds the largest filled box', () => {
    const on = new Uint8Array(6 * 4).fill(1);
    on[0] = 0;
    on[5] = 0;
    on[23] = 0;
    expect(largestBox(on, 6, 4)).toEqual({ x: 1, y: 0, width: 4, height: 4 });
  });

  it('evens out a darker shot', () => {
    const light = [new Float32Array([100, 100]), new Float32Array([80, 80])];
    const reach = [new Float32Array([1, 1]), new Float32Array([1, 1])];
    const [a, b] = evenOut(light, reach);
    expect(Math.abs(a * 100 - b * 80)).toBeLessThan(4);
    // They meet halfway.
    expect(b).toBeGreaterThan(1.05);
    expect(a).toBeLessThan(0.95);
  });

  it('tells each photo found, each pair matched once and each pair fitted, whatever the layout tries', () => {
    const all = scene(700, 200);
    const shots = [0, 150, 300, 440].map((from) =>
      cut(all, 700, from, 260, 200),
    );
    for (const layout of [
      'auto',
      'perspective',
      'cylindrical',
      'reposition',
    ] as const) {
      const told: number[] = [];
      const plan = planPanorama(shots, layout, (done) => told.push(done));
      expect(plan.dropped, layout).toEqual([]);
      // Four found, six pairs matched once, each fitted once a model: a
      // cylinder tried after the flat plan fits again but matches no
      // pair again.
      const all = planSteps(4, layout);
      expect(all, layout).toBe(
        layout === 'auto' || layout === 'cylindrical' ? 22 : 16,
      );
      expect(told.at(-1), layout).toBe(all);
      // Step by step, but for `auto` that needs no cylinder: its fits
      // left told at once at the end.
      expect(told.slice(0, 16), layout).toEqual(
        Array.from({ length: 16 }, (_, i) => i + 1),
      );
    }
  });

  it('puts two shots of a scene back together, seam and exposure unseen', () => {
    const all = scene(400, 200);
    const a = cut(all, 400, 0, 260, 200);
    const b = cut(all, 400, 140, 260, 200, 0.85);
    for (const layout of ['perspective', 'reposition', 'auto'] as const) {
      const plan = planPanorama([a, b], layout);
      expect(plan.dropped).toEqual([]);
      const [x, y] = applyH(plan.placed[1].h, 0, 0);
      expect(x).toBeCloseTo(140, 0);
      expect(y).toBeCloseTo(0, 0);
    }
    const plan = planPanorama([a, b], 'perspective');
    const out = stitch([pixelsOf(a), pixelsOf(b)], plan);
    expect([out.width, out.height]).toEqual([400, 200]);
    // Close to the scene everywhere, and as light on the darker shot's side
    // as on the other: the two met halfway.
    let off = 0;
    const ratio = [0, 0];
    for (let y = 2; y < 198; y += 3) {
      for (let x = 2; x < 398; x += 3) {
        const v = out.data[(y * 400 + x) * 4] / 255;
        const truth = all[y * 400 + x];
        off = Math.max(off, Math.abs(v - truth));
        if (x < 120) ratio[0] += v - truth;
        if (x > 280) ratio[1] += v - truth;
      }
    }
    expect(off).toBeLessThan(0.12);
    expect(Math.abs(ratio[0] - ratio[1]) / 2000).toBeLessThan(0.02);
    expect(out.data.every((v, k) => k % 4 !== 3 || v === 255)).toBe(true);
  });

  it('crops off the clear round a tilted shot', () => {
    const all = scene(400, 240);
    const a = { ...cut(all, 400, 0, 260, 240) };
    // The second shot a little lower: its top and the first's bottom stand out.
    const b = cut(all, 400, 140, 260, 240);
    const lower = new Float32Array(260 * 220);
    lower.set(b.data.subarray(20 * 260));
    const plan = planPanorama(
      [
        { data: a.data.subarray(0, 260 * 220), width: 260, height: 220 },
        { data: lower, width: 260, height: 220 },
      ],
      'reposition',
    );
    const pictures = plan.sizes.map((_, k) =>
      pixelsOf(
        k === 0
          ? { data: a.data.subarray(0, 260 * 220), width: 260, height: 220 }
          : { data: lower, width: 260, height: 220 },
      ),
    );
    const whole = stitch(pictures, plan);
    expect(whole.height).toBeGreaterThan(235);
    expect(whole.data[3]).toBe(255);
    expect(whole.data[(whole.width - 2) * 4 + 3]).toBe(0);
    const cropped = stitch(pictures, plan, { crop: true });
    expect(cropped.width).toBeGreaterThan(380);
    expect(cropped.height).toBeLessThan(205);
    expect(cropped.data.every((v, k) => k % 4 !== 3 || v === 255)).toBe(true);
  });

  it('drops a shot that matches nothing', () => {
    const all = scene(400, 200);
    const a = cut(all, 400, 0, 260, 200);
    const blank = {
      data: new Float32Array(260 * 200).fill(0.4),
      width: 260,
      height: 200,
    };
    const plan = planPanorama([a, blank], 'perspective');
    expect(plan.dropped).toEqual([1]);
  });

  it('wraps a wide sweep round a cylinder', () => {
    const all = scene(400, 200);
    const a = cut(all, 400, 0, 260, 200);
    const b = cut(all, 400, 140, 260, 200);
    const plan = planPanorama([a, b], 'cylindrical');
    expect(plan.layout).toBe('cylindrical');
    expect(plan.focal).toBeGreaterThan(0);
    expect(plan.dropped).toEqual([]);
    const out = stitch([pixelsOf(a), pixelsOf(b)], plan);
    expect(out.width).toBeGreaterThan(300);
  });
});

describe('stitching the GPU engine’s levels', () => {
  it('stitches levels as bytes, unrounded and past white', () => {
    const all = scene(400, 200);
    const a = cut(all, 400, 0, 260, 200);
    const b = cut(all, 400, 140, 260, 200, 0.85);
    const plan = planPanorama([a, b], 'perspective');
    const levels = (gray: typeof a, by = 1) => {
      const bytes = pixelsOf(gray);
      return {
        width: bytes.width,
        height: bytes.height,
        data: Float32Array.from(bytes.data, (v, i) =>
          i % 4 === 3 ? v : v * by,
        ),
      };
    };
    const bytes = stitch([pixelsOf(a), pixelsOf(b)], plan);
    const floats = stitch([levels(a), levels(b)], plan);
    expect(floats.data).toBeInstanceOf(Float32Array);
    let apart = 0;
    for (let i = 0; i < bytes.data.length; i++) {
      apart = Math.max(apart, Math.abs(bytes.data[i] - floats.data[i]));
    }
    expect(apart).toBeLessThanOrEqual(0.5);
    // Twice as bright: past white, not clipped.
    const bright = stitch([levels(a, 2), levels(b, 2)], plan);
    let most = 0;
    for (let i = 0; i < bright.data.length; i++) {
      if (i % 4 !== 3) most = Math.max(most, bright.data[i]);
    }
    expect(most).toBeGreaterThan(300);
  });
});
