import {
  adjustNumbers,
  developRaw,
  type FormValues,
  type Profile,
  profileColor,
  type RawPixels,
  rawGain,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  isFlowProblem,
  ownValue,
  type PhotoDocument,
  type Step,
  type WhiteBalancePorts,
  whiteBalanceFlow,
} from '../../src';
import { after, EMPTY, levelsAt } from '../fixtures';

/*
 * The white balance dropper: what it is told of the color there, and the
 * picture the engine's own formulas then make of it.
 */

type Color = [number, number, number];
const AT = { x: 0.4, y: 0.6 };

let count = 0;
const step = (toolId: string, values: FormValues = {}): Step => ({
  id: `${toolId.slice(6)}-${++count}`,
  toolId,
  values,
  enabled: true,
});
const of = (...steps: Step[]): PhotoDocument => ({ ...EMPTY, steps });

/** 5 × 5 pixels of one color, `alpha` of 255. */
const patchOf = (color: readonly number[], alpha = 255) => ({
  width: 5,
  height: 5,
  data: Uint8ClampedArray.from(
    Array.from({ length: 25 }, () => [...color, alpha]).flat(),
  ),
});

/** How far apart a color's channels are. */
const spread = (color: readonly number[]) =>
  Math.max(...color) - Math.min(...color);

/** A window whose photo is one color wherever it is read, writing down after which step. */
function windowOf(color: readonly number[], alpha?: number) {
  const read: (string | null)[] = [];
  const ports: WhiteBalancePorts = {
    openedLevels: async () => levelsAt({ 80: 1, 90: 1 }),
    patch: async (at, step) => {
      expect(at).toEqual(AT);
      read.push(step);
      return patchOf(color, alpha);
    },
  };
  return { ports, read };
}

async function pick(photo: PhotoDocument, ports: WhiteBalancePorts) {
  const flow = await whiteBalanceFlow(photo, AT, ports);
  if (isFlowProblem(flow)) throw new Error(flow.problem);
  const edit = flow.make(photo, []);
  return { picked: flow.picked, edit, photo: after(photo, edit) };
}

/** A color as the photo's own Adjust makes it (saturation and vibrance aside, which keep a gray gray). */
function adjusted(photo: PhotoDocument, color: Color) {
  const of = (key: string) => Number(ownValue(photo, 'layer:adjust', key) ?? 0);
  const { gain, lift, contrast, shift } = adjustNumbers({
    exposure: of('exposure'),
    brightness: of('brightness'),
    contrast: of('contrast'),
    saturation: 0,
    vibrance: 0,
    temperature: of('temperature'),
    tint: of('tint'),
  });
  return profileColor(
    (ownValue(photo, 'layer:adjust', 'profile') ?? 'standard') as Profile,
    100,
    color,
  ).map((value, i) =>
    Math.min(
      255,
      Math.max(
        0,
        Math.round(contrast * (value * gain + lift - 128) + 128 + shift[i]),
      ),
    ),
  );
}

describe('the white balance dropper on a photo', () => {
  it('makes the place gray, whatever light and profile are over it, one undo', async () => {
    for (const color of [
      [140, 128, 108],
      [96, 104, 120],
      [180, 170, 175],
    ] as Color[]) {
      for (const values of [
        null,
        { contrast: 30, profile: 'vivid', temperature: -60, tint: 12 },
        { exposure: -14, brightness: 8, contrast: -10, vibrance: 20 },
      ]) {
        const photo = values ? of(step('layer:adjust', values)) : of();
        const { photo: gray, edit } = await pick(photo, windowOf(color).ports);
        expect(spread(adjusted(gray, color))).toBeLessThanOrEqual(3);
        expect(edit?.label).toBe('White balance');
        expect(edit?.key).toBeUndefined();
        // Only the two values: the rest as it was.
        expect(gray.steps).toHaveLength(1);
        expect(gray.steps[0].values).toMatchObject({
          ...values,
          temperature: expect.any(Number),
          tint: expect.any(Number),
        });
      }
    }
  });

  it('reads the color Adjust is given, and looks at what shows of the photo itself', async () => {
    const crop = step('layer:crop');
    const tone = step('layer:tone');
    const adjust = step('layer:adjust');
    const vignette = step('layer:vignette');
    const { ports, read } = windowOf([120, 128, 140]);
    await pick(of(crop, tone, adjust, vignette), ports);
    expect(read).toEqual([vignette.id, tone.id]);
    // Without one yet: where it is to go, under the tone.
    read.length = 0;
    await pick(of(crop, tone), ports);
    expect(read).toEqual([tone.id, crop.id]);
    read.length = 0;
    await pick(of(), ports);
    expect(read).toEqual([null, null]);
  });

  it('goes as far as the sliders do, and says some is left', async () => {
    const { picked } = await pick(of(), windowOf([250, 180, 90]).ports);
    expect(picked).toMatchObject({ temperature: -100, short: true });
    const fine = await pick(of(), windowOf([140, 128, 108]).ports);
    expect(fine.picked.short).toBe(false);
  });

  it('refuses a clear, a clipped and a black place, and a hidden layer', async () => {
    const problem = async (
      color: readonly number[],
      alpha?: number,
      photo = of(),
    ) => {
      const { ports } = windowOf(color, alpha);
      return whiteBalanceFlow(photo, AT, ports);
    };
    expect(await problem([128, 120, 110], 0)).toEqual({ problem: 'clear' });
    expect(await problem([255, 240, 200])).toEqual({ problem: 'too-bright' });
    expect(await problem([6, 4, 3])).toEqual({ problem: 'too-dark' });
    // Bright, no channel clipped: a wall.
    expect(await problem([250, 246, 240])).toHaveProperty('picked');
    const hidden = { ...step('layer:adjust'), enabled: false };
    expect(await problem([140, 128, 110], 255, of(hidden))).toMatchObject({
      problem: 'held',
      held: [{ by: 'hidden' }],
    });
  });
});

describe('the white balance dropper on a RAW', () => {
  /** A RAW of one light (0–1 of the sensor), and the pixels that set its automatic gain to `gain`. */
  const camera = (light: Color, gain: number): RawPixels => {
    const data = new Uint16Array(400 * 3);
    // The brightest ordinary light: what is brought to 0.9.
    const bright = Math.round((0.9 / gain) * 65535) - 16;
    for (let i = 0; i < 400; i++) {
      const color =
        i < 8 ? [bright, bright, bright] : light.map((v) => v * 65535);
      data.set(color, i * 3);
    }
    return { width: 20, height: 20, data };
  };
  const settingsOf = (photo: PhotoDocument) =>
    Object.fromEntries(
      ['exposure', 'auto', 'temperature', 'tint', 'highlights'].map((key) => [
        key,
        ownValue(photo, 'layer:raw', key),
      ]),
    );
  /** The color its last pixel is developed to. */
  const developed = (raw: RawPixels, photo: PhotoDocument) => [
    ...developRaw(raw, settingsOf(photo)).slice(-4, -1),
  ];
  const windowFor = (
    raw: RawPixels,
    photo: PhotoDocument,
  ): WhiteBalancePorts => ({
    // A black frame is a photo still: its light is the camera's.
    openedLevels: async () => levelsAt({ 0: 1 }),
    patch: async () => patchOf(developed(raw, photo)),
    cameraData: async () => 'camera',
    cameraGain: async (linear) => {
      expect(linear).toBe('camera');
      return rawGain(raw);
    },
  });

  it('makes the light there gray on the camera’s data, whatever it was developed with', async () => {
    for (const [light, gain] of [
      [[0.12, 0.1, 0.07], 3],
      [[0.09, 0.1, 0.13], 1.4],
      // Rolled off: over the knee of the highlights.
      [[0.32, 0.3, 0.24], 3],
    ] as [Color, number][]) {
      const raw = camera(light, gain);
      for (const values of [
        {},
        { exposure: -1, temperature: 35, tint: -20 },
        { exposure: -1.5, highlights: -60 },
        { auto: false, exposure: 1 },
      ]) {
        const photo = of(step('layer:raw', { linear: 'camera', ...values }));
        const { photo: gray, picked } = await pick(
          photo,
          windowFor(raw, photo),
        );
        expect(spread(developed(raw, gray))).toBeLessThanOrEqual(3);
        expect(picked.short).toBe(false);
        expect(gray.steps).toHaveLength(1);
      }
    }
  });

  it('adds Camera RAW when the photo has none, and puts a second white balance back', async () => {
    const raw = camera([0.12, 0.1, 0.07], 3);
    const photo = of(
      step('layer:adjust', { temperature: 40, tint: 5, contrast: 20 }),
    );
    const { photo: gray } = await pick(photo, windowFor(raw, photo));
    expect(gray.steps[0]).toMatchObject({
      toolId: 'layer:raw',
      values: { linear: 'camera', temperature: expect.any(Number) },
    });
    expect(gray.steps[1].values).toMatchObject({
      temperature: 0,
      tint: 0,
      contrast: 20,
    });
    expect(spread(developed(raw, gray))).toBeLessThanOrEqual(3);
  });

  it('tells a clipped white from a gray that looks the same', async () => {
    const down = of(step('layer:raw', { linear: 'camera', exposure: -2 }));
    // Two whites shown at about 137: full in the sensor, and a third of it.
    const full = camera([1, 1, 1], 1);
    const third = camera([0.335, 0.33, 0.32], 3);
    const shown = (raw: RawPixels) => developed(raw, down)[0];
    expect(Math.abs(shown(full) - shown(third))).toBeLessThan(8);
    expect(await whiteBalanceFlow(down, AT, windowFor(full, down))).toEqual({
      problem: 'too-bright',
    });
    expect((await pick(down, windowFor(third, down))).picked.short).toBe(false);
    // One channel full is enough, and so is one rolled off to white.
    const red = camera([0.99, 0.5, 0.3], 1);
    expect(await whiteBalanceFlow(down, AT, windowFor(red, down))).toEqual({
      problem: 'too-bright',
    });
    const open = of(step('layer:raw', { linear: 'camera', exposure: 1.6 }));
    const bright = camera([0.9, 0.88, 0.8], 1);
    expect(await whiteBalanceFlow(open, AT, windowFor(bright, open))).toEqual({
      problem: 'too-bright',
    });
  });

  it('says when the light is past the sliders', async () => {
    const raw = camera([0.3, 0.12, 0.05], 1.5);
    const photo = of();
    const { picked } = await pick(photo, windowFor(raw, photo));
    expect(picked).toMatchObject({ temperature: -100, short: true });
  });
});

describe('on a canvas with no photo under its layers', () => {
  const bare = (levels: Record<number, number>) => {
    const { ports, read } = windowOf([208, 176, 128]);
    return {
      ports: { ...ports, openedLevels: async () => levelsAt(levels) },
      read,
    };
  };

  it('says so and reads nothing: it would color the canvas, not what is pressed', async () => {
    const blanks: Record<number, number>[] = [{ 208: 900 }, {}];
    for (const levels of blanks) {
      const { ports, read } = bare(levels);
      expect(await whiteBalanceFlow(of(step('layer:fill')), AT, ports)).toEqual(
        { problem: 'blank' },
      );
      expect(read).toEqual([]);
    }
  });

  it('works where other photos make the bottom', async () => {
    const { ports } = bare({ 255: 900 });
    const collage = of(step('layer:collage', { photos: ['a', 'b'] }));
    expect(await whiteBalanceFlow(collage, AT, ports)).toMatchObject({
      picked: { short: false },
    });
  });
});
