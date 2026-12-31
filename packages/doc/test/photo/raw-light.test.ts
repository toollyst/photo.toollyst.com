import {
  AUTO_LIGHT,
  adjustNumbers,
  developRaw,
  type FormValues,
  lightKey,
  type RawPixels,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type AutoPart,
  autoSettingsFlow,
  type ExposurePorts,
  exposureOf,
  isFlowProblem,
  leftOvers,
  matchExposureFlow,
  ownValue,
  type PhotoDocument,
  photoLight,
  type Step,
  toolOfValue,
} from '../../src';
import { after, EMPTY, tools } from '../fixtures';

/*
 * Auto and matching exposures on a photo opened from a RAW file: exposure,
 * temperature and tint are set on its camera's data, in stops, and the same
 * ones left in Adjust go.
 */

const ADJUST = 'layer:adjust';
const RAW = 'layer:raw';

let count = 0;
const step = (toolId: string, values: FormValues = {}): Step => ({
  id: `s${++count}`,
  toolId,
  values,
  enabled: true,
});
const of = (...steps: Step[]): PhotoDocument => ({ ...EMPTY, steps });

/** A dim scene with a warm cast, dark to light. */
const SCENE: RawPixels = (() => {
  const [width, height] = [40, 30];
  const data = new Uint16Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const light = 0.004 + 0.5 * (i / (width * height)) ** 2;
    data.set(
      [1.25 * light, light, 0.72 * light].map((v) => v * 65535),
      i * 3,
    );
  }
  return { width, height, data };
})();

/** A window whose photo is that RAW, drawn by the engine's own formulas; Tone is left out. */
function windowFor() {
  let drawn = 0;
  const ports: ExposurePorts = {
    cameraData: async () => 'camera',
    measure: async (document) => {
      drawn++;
      const photo = { ...document, groups: {} };
      const of = (tool: string, key: string) =>
        ownValue(photo, tool, key) as number | undefined;
      const data = developRaw(SCENE, {
        exposure: of(RAW, 'exposure'),
        temperature: of(RAW, 'temperature'),
        tint: of(RAW, 'tint'),
        highlights: of(RAW, 'highlights'),
      });
      const { gain, contrast, lift, shift } = adjustNumbers({
        exposure: of(ADJUST, 'exposure') ?? 0,
        brightness: 0,
        contrast: of(ADJUST, 'contrast') ?? 0,
        saturation: 0,
        vibrance: 0,
        temperature: of(ADJUST, 'temperature') ?? 0,
        tint: of(ADJUST, 'tint') ?? 0,
      });
      for (let i = 0; i < data.length; i++) {
        if (i % 4 === 3) continue;
        data[i] = contrast * (data[i] * gain + lift - 128) + 128 + shift[i % 4];
      }
      return { width: SCENE.width, height: SCENE.height, data };
    },
  };
  return { ports, count: () => drawn };
}

async function auto(photo: PhotoDocument, parts?: readonly AutoPart[]) {
  const { ports, count } = windowFor();
  const flow = await autoSettingsFlow(photo, ports, parts);
  if (isFlowProblem(flow)) throw new Error(flow.problem);
  const edit = flow.make(photo, []);
  return {
    ...flow,
    edit,
    renders: count(),
    photo: edit ? after(photo, edit) : photo,
  };
}

const lightOf = async (photo: PhotoDocument) =>
  (await photoLight(photo, windowFor().ports)) ?? 0;

describe('Auto on a RAW', () => {
  it('sets exposure, temperature and tint on its camera data, the rest where they always are', async () => {
    const { photo, values, raw, renders } = await auto(EMPTY);
    expect(raw).toBe(true);
    expect(tools(photo)).toEqual([RAW, ADJUST, 'layer:tone']);
    expect(photo.steps[0].values).toMatchObject({
      linear: 'camera',
      exposure: values.exposure,
      temperature: values.temperature,
      tint: values.tint,
    });
    // Warm light: cooler, and gray after.
    expect(values.temperature).toBeLessThan(-30);
    expect(ownValue(photo, ADJUST, 'exposure')).toBe(0);
    expect(ownValue(photo, ADJUST, 'temperature')).toBe(0);
    expect(renders).toBeLessThanOrEqual(6);
    const bare = of(photo.steps[0]);
    expect(Math.abs((await lightOf(bare)) - AUTO_LIGHT)).toBeLessThan(0.3);
    // In twentieths of a stop.
    expect((values.exposure ?? 0) * 20).toBeCloseTo(
      Math.round((values.exposure ?? 0) * 20),
      6,
    );
  });

  it('is the same twice, with an exposure left in Adjust taken back in the same undo', async () => {
    const first = await auto(EMPTY);
    const again = await auto(first.photo);
    expect(again.values).toEqual(first.values);
    expect(again.edit).toBeNull();
    // Older work, or a JPEG's settings synced: Adjust's, and a raw Highlights.
    const old = of(
      step(RAW, { linear: 'camera', highlights: -40, exposure: 1 }),
      step(ADJUST, { exposure: -62, temperature: 20, contrast: 3 }),
    );
    expect(leftOvers(old).map(({ key, value }) => [key, value])).toEqual([
      ['exposure', -62],
      ['temperature', 20],
      ['highlights', -40],
    ]);
    const { photo, values } = await auto(old);
    expect(leftOvers(photo)).toEqual([]);
    expect(values).toEqual(first.values);
    expect((await auto(photo)).edit).toBeNull();
  });

  it('its white balance alone leaves everything else, but a second one', async () => {
    const photo = of(
      step(RAW, { linear: 'camera', exposure: 0.5, temperature: 70 }),
      step(ADJUST, { contrast: 12, tint: 9, exposure: 4 }),
    );
    const { photo: done, values } = await auto(photo, ['white-balance']);
    expect(Object.keys(values).sort()).toEqual(['temperature', 'tint']);
    expect(done.steps[0].values).toMatchObject({
      exposure: 0.5,
      temperature: values.temperature,
    });
    expect(done.steps[1].values).toMatchObject({
      contrast: 12,
      tint: 0,
      exposure: 4,
    });
  });

  it('changes nothing of a photo whose own layer is hidden or locked, and says which', async () => {
    const { ports, count } = windowFor();
    const locked = { ...step(RAW, { linear: 'camera' }), locked: true };
    const flow = await autoSettingsFlow(of(locked), ports, ['white-balance']);
    expect(flow).toEqual({
      problem: 'held',
      held: [{ toolId: RAW, stepId: locked.id, by: 'locked' }],
    });
    const hidden = { ...step('layer:tone'), enabled: false };
    expect(await autoSettingsFlow(of(hidden), ports)).toMatchObject({
      problem: 'held',
    });
    expect(count()).toBe(0);
  });
});

describe('matching exposures on a RAW', () => {
  it('sets it in stops of its camera data, one left in Adjust taken back', async () => {
    const reference = of(step(RAW, { linear: 'camera', exposure: -1.25 }));
    const light = await lightOf(reference);
    const photo = of(step(ADJUST, { exposure: 30, contrast: 0 }));
    const { ports } = windowFor();
    const flow = await matchExposureFlow(photo, light, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(flow.matched).toMatchObject({ from: 0, stops: true });
    const done = after(photo, flow.make(photo, []));
    expect(exposureOf(done)).toBeCloseTo(-1.25, 1);
    expect(ownValue(done, ADJUST, 'exposure')).toBe(0);
    expect(Math.abs((await lightOf(done)) - light)).toBeLessThanOrEqual(0.05);
    const twice = await matchExposureFlow(done, light, ports);
    if (isFlowProblem(twice)) throw new Error(twice.problem);
    expect(twice.make(done, [])).toBeNull();
  });
});

it('a value has one place: a RAW’s exposure and white balance its camera data', () => {
  expect(toolOfValue('exposure', true)).toBe(RAW);
  expect(toolOfValue('exposure', false)).toBe(ADJUST);
  expect(toolOfValue('highlights', true)).toBe('layer:tone');
  expect(toolOfValue('contrast', true)).toBe(ADJUST);
  expect(lightKey(new Uint8ClampedArray(4))).toBeNull();
});
