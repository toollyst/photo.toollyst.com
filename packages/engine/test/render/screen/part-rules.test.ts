import { describe, expect, it } from 'vitest';
import { applyPresence } from '../../../src/adjust/presence';
import { vignettePixels } from '../../../src/adjust/vignette';
import {
  edgeMask,
  edgeStrength,
  reduceNoise,
  sharpenOnCopy,
  sharpenPixels,
  sharpenReach,
} from '../../../src/filters/detail';
import { grainNoise } from '../../../src/filters/grain';
import { smallBlur } from '../../../src/filters/small-blur';
import { layerSpecs } from '../../../src/layers';
import type { StepJob } from '../../../src/render/protocol';
import { seededRandom } from '../../../src/render/random';
import {
  boxesUnder,
  partReaches,
  showsInPixels,
} from '../../../src/render/screen/part-rules';

/*
 * What is on the screen at 100 % is drawn on that part of the photo alone
 * (`render/screen/part.ts`): it comes out as that part of the whole picture does.
 */

const W = 400;
const H = 300;
const whole = { width: W, height: H };
const VIEW = { x: 150, y: 110, width: 80, height: 60 };

/** Shapes with edges, slow shading and grain on them. */
function picture() {
  const next = seededRandom(3);
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const base =
        (Math.floor(x / 23) + Math.floor(y / 17)) % 2 ? 70 : 170 + x / 10;
      for (let c = 0; c < 3; c++) {
        data[i + c] = base + c * 12 + (next() - 0.5) * 30;
      }
      data[i + 3] = 255;
    }
  }
  return data;
}

function cut(
  data: Uint8ClampedArray,
  across: number,
  box: { x: number; y: number; width: number; height: number },
) {
  const out = new Uint8ClampedArray(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const from = ((box.y + y) * across + box.x) * 4;
    out.set(data.subarray(from, from + box.width * 4), y * box.width * 4);
  }
  return out;
}

/** The view drawn from the whole picture, and from it with `margin` round it. */
function bothWays(
  margin: number,
  draw: (
    data: Uint8ClampedArray,
    width: number,
    height: number,
    part: { x: number; y: number; whole: typeof whole },
  ) => void,
) {
  const all = picture();
  draw(all, W, H, { x: 0, y: 0, whole });
  const box = {
    x: VIEW.x - margin,
    y: VIEW.y - margin,
    width: VIEW.width + 2 * margin,
    height: VIEW.height + 2 * margin,
  };
  const part = cut(picture(), W, box);
  draw(part, box.width, box.height, { x: box.x, y: box.y, whole });
  return {
    whole: cut(all, W, VIEW),
    part: cut(part, box.width, {
      x: margin,
      y: margin,
      width: VIEW.width,
      height: VIEW.height,
    }),
  };
}

const mostApart = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
  a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);
const meanApart = (a: Uint8ClampedArray, b: Uint8ClampedArray) =>
  a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / (a.length * 0.75);

const step = (kind: string, props = {}, more: Partial<StepJob> = {}) =>
  ({
    id: kind,
    enabled: true,
    layers: [{ id: 'layer', kind, props }],
    ...more,
  }) as StepJob;

/** What the rules say a layer needs round a part of a `W` × `H` picture. */
function reachOf(kind: string, props = {}) {
  const said = partReaches([step(kind, props)], 0, whole);
  if ('blocked' in said) throw new Error(JSON.stringify(said.blocked));
  return said.steps[0].reach;
}

describe('a part of the photo drawn on its own', () => {
  it('is sharpened as in the whole, with what the rules say round it', () => {
    for (const props of [
      { radius: 0.7 },
      { radius: 1, masking: 50 },
      { radius: 3, masking: 50 },
      { radius: 1.5, noise: 60 },
      { radius: 1.5, shadowFade: 60 },
    ]) {
      const settings = {
        amount: 120,
        threshold: 2,
        detail: 25,
        masking: 0,
        ...props,
      };
      const reach = reachOf('sharpen', settings);
      const { whole, part } = bothWays(reach, (data, w, h) => {
        const { reach } = sharpenOnCopy(settings, 1);
        const soft = smallBlur(data, w, h, Math.min(reach, 1.9));
        sharpenPixels(data, soft, w, h, { ...settings, reach });
      });
      expect(mostApart(whole, part), JSON.stringify(props)).toBeLessThan(2);
    }
  });

  it('has its noise taken out by the whole photo’s sizes', () => {
    const settings = {
      luminance: 60,
      luminanceDetail: 50,
      luminanceContrast: 0,
      color: 40,
      colorDetail: 50,
      colorSmoothness: 50,
    };
    const { whole, part } = bothWays(
      reachOf('noise-reduction', settings),
      (data, w, h, { whole }) => reduceNoise(data, w, h, settings, whole),
    );
    expect(mostApart(whole, part)).toBeLessThan(2);
    // By its own size it would be another picture.
    const own = bothWays(20, (data, w, h) => reduceNoise(data, w, h, settings));
    expect(meanApart(own.whole, own.part)).toBeGreaterThan(0.3);
  });

  it('has its texture and clarity by the whole photo’s sizes', () => {
    const settings = { texture: 50, clarity: 50, dehaze: 0 };
    const { whole, part } = bothWays(
      reachOf('presence', settings),
      (data, w, h, { whole }) => applyPresence(data, w, h, settings, whole),
    );
    expect(meanApart(whole, part)).toBeLessThan(0.2);
  });

  it('is darkened where it lies in the photo', () => {
    const settings = {
      amount: 60,
      size: 10,
      softness: 80,
      roundness: 30,
      highlights: 20,
    };
    const { whole, part } = bothWays(0, (data, w, h, at) =>
      vignettePixels(data, w, h, 'highlight', settings, at),
    );
    expect(mostApart(whole, part)).toBe(0);
  });

  it('has the very grains of the photo there', () => {
    for (const noise of [
      { color: false, roughness: 0, seed: 7 },
      { color: true, roughness: 60, seed: 12 },
    ]) {
      const all = grainNoise(W, H, noise);
      expect(grainNoise(W, H, noise, VIEW)).toEqual(cut(all, W, VIEW));
    }
  });
});

describe('what may be drawn on a part', () => {
  it('is only what the rules name: every other kind says it can’t', () => {
    const allowed = Object.keys(layerSpecs).filter(
      (kind) => 'steps' in partReaches([step(kind)], 0, whole),
    );
    expect(allowed.sort()).toMatchInlineSnapshot(`
      [
        "adjust",
        "animation",
        "artboards",
        "audio",
        "black-white",
        "brightness-contrast",
        "calibration",
        "channel-mixer",
        "color-balance",
        "color-grading",
        "crop",
        "curve",
        "deblur",
        "denoise",
        "duotone",
        "encode",
        "exposure",
        "gradient-map",
        "grain",
        "high-pass",
        "hue",
        "hue-saturation",
        "lut",
        "median",
        "mixer",
        "noise-reduction",
        "pdf",
        "photo-filter",
        "point-color",
        "posterize",
        "presence",
        "selective-color",
        "sharpen",
        "split",
        "threshold",
        "timeline",
        "tone",
        "vignette",
      ]
    `);
  });

  it('is nothing with a mask, on a layer, or judging the whole photo', () => {
    const blocked = (job: StepJob) => {
      const said = partReaches([job], 0, whole);
      return 'blocked' in said ? said.blocked : null;
    };
    expect(blocked(step('adjust', { mask: 'linear' }))).toEqual({
      stepId: 'adjust',
      kind: 'adjust',
      because: 'mask',
    });
    expect(blocked(step('adjust', {}, { board: 'b' }))?.because).toBe('board');
    expect(blocked(step('presence', { dehaze: 20 }))?.value).toBe('Dehaze');
    expect(blocked(step('presence', { clarity: 20 }))).toBeNull();
    expect(blocked(step('levels', { auto: true }))?.value).toBeDefined();
    expect(blocked(step('noise-reduction', { jpeg: true }))?.value).toBe(
      'Remove JPEG artifact',
    );
    expect(blocked(step('sharpen', { remove: 'lens' }))?.value).toBe(
      'Blur to remove',
    );
    expect(blocked(step('text'))).toEqual({ stepId: 'text', kind: 'text' });
    // Hidden, it draws nothing.
    expect(blocked(step('text', {}, { enabled: false }))).toBeNull();
  });

  it('starts from the first step that changed', () => {
    const jobs = [step('text'), step('sharpen', { radius: 1 }), step('adjust')];
    expect('blocked' in partReaches(jobs, 0, whole)).toBe(true);
    const said = partReaches(jobs, 1, whole);
    expect('steps' in said && said.steps.map(({ reach }) => reach)).toEqual([
      4, 0,
    ]);
  });

  it('is moved by what a crop cut off, and as far as the picture under it goes', () => {
    const area = { x: 0.25, y: 0.1, width: 0.5, height: 0.8 };
    const said = partReaches(
      [
        step('denoise'),
        step('crop', { area, aspect: '1:1' }),
        step('sharpen', { radius: 1 }),
        step('crop', { area: { x: 0.5, y: 0, width: 0.5, height: 1 } }),
        step('crop', { area }, { enabled: false }),
        step('vignette'),
      ],
      0,
      whole,
    );
    if ('blocked' in said) throw new Error(JSON.stringify(said.blocked));
    // 200 × 240 at 100, 30; the square in it 200 × 200 at 100, 50; then its
    // right half.
    expect(said.whole).toEqual({ width: 100, height: 200 });
    expect(said.steps.map(({ on }) => [on.width, on.height])).toEqual([
      [400, 300],
      [400, 300],
      [200, 200],
      [200, 200],
      [100, 200],
      [100, 200],
    ]);
    const box = { x: 10, y: 0, width: 40, height: 50 };
    const sharpened = { x: 106, y: 0, width: 48, height: 54 };
    expect(boxesUnder(box, said.steps)).toEqual([
      { ...sharpened, x: 206, y: 50 },
      { ...sharpened, x: 206, y: 50 },
      sharpened,
      { ...box, x: 110 },
      box,
      box,
      box,
    ]);
    // What turns or bends it can't be told of so: the smaller copy shows.
    for (const kind of ['transform', 'lens-correction', 'resize']) {
      const turned = partReaches([step('denoise'), step(kind)], 0, whole);
      expect('blocked' in turned && turned.blocked.kind).toBe(kind);
    }
  });

  it('is asked of values that show only in the photo’s own pixels', () => {
    expect(
      ['sharpen', 'grain', 'noise-reduction', 'denoise'].map((kind) =>
        showsInPixels(step(kind)),
      ),
    ).toEqual([true, true, true, true]);
    expect(showsInPixels(step('adjust'))).toBe(false);
    expect(showsInPixels(undefined)).toBe(false);
  });
});

describe('sharpening on the smaller copy', () => {
  it('reaches as far as its pixels can show, and gives way to smaller differences', () => {
    const scale = 2048 / 6000;
    expect(sharpenOnCopy({ radius: 1, threshold: 4 }, 1)).toEqual({
      reach: 1,
      threshold: 4,
    });
    const fine = sharpenOnCopy({ radius: 1, threshold: 4 }, scale);
    expect(fine.reach).toBe(0.4);
    expect(fine.threshold).toBeCloseTo(0.64, 5);
    const wide = sharpenOnCopy({ radius: 6, threshold: 4 }, scale);
    expect(wide.reach).toBeCloseTo(2.048, 3);
    expect(wide.threshold).toBeCloseTo(4 * scale ** 2, 5);
    // Never wider than what was asked.
    expect(sharpenOnCopy({ radius: 0.2, threshold: 4 }, scale).reach).toBe(0.2);
  });

  it('knows its edges beforehand, the same as found on the way', () => {
    const data = picture();
    const soft = smallBlur(data, W, H, 1);
    const settings = { amount: 100, threshold: 0, detail: 100, masking: 40 };
    const found = data.slice();
    sharpenPixels(found, soft, W, H, settings);
    const given = data.slice();
    const mask = edgeMask(edgeStrength(data, W, H), W, H, 40, 1);
    sharpenPixels(given, soft, W, H, settings, mask);
    expect(given).toEqual(found);
    expect(sharpenReach({ reach: 1, masking: 40 })).toBeGreaterThan(0);
  });
});
