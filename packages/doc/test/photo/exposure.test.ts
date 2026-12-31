import { lightKey } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type ExposurePorts,
  exposureOf,
  isFlowProblem,
  MEASURE_SIDE,
  matchExposureFlow,
  ownSettings,
  type PhotoDocument,
  photoLight,
  setExposure,
} from '../../src';
import { add, after, EMPTY, tools } from '../fixtures';

/**
 * A window that draws a photo of one gray (`level`, sRGB), with half of it
 * `bright`, as Adjust's exposure makes it: encoded values doubled every 50,
 * clipped; a text layer drawn white over a quarter. It writes down each
 * document it draws.
 */
function windowFor(level: number, bright = level) {
  const drawn: Pick<PhotoDocument, 'steps' | 'groups'>[] = [];
  const ports: ExposurePorts = {
    measure: async (document, longestSide) => {
      drawn.push(document);
      expect(longestSide).toBe(MEASURE_SIDE);
      const exposure = exposureOf(document);
      const gain = 2 ** (exposure / 50);
      const text = document.steps.some(
        (step) => step.toolId === 'layer:text' && step.enabled,
      );
      const data = new Uint8ClampedArray(16 * 4);
      for (let i = 0; i < 16; i++) {
        const base = i < 8 ? level : bright;
        const value = text && i < 4 ? 255 : Math.min(255, base * gain);
        data.set([value, value, value, 255], i * 4);
      }
      return { width: 4, height: 4, data };
    },
  };
  return { ports, drawn };
}

describe('matching total exposures', () => {
  it('measures what the photo’s own settings show, not its layers or export', async () => {
    const photo = add(
      add(
        add(EMPTY, 'layer:adjust', { values: { exposure: 10 } }),
        'layer:text',
      ),
      'layer:encode',
    );
    expect(tools(ownSettings(photo) as PhotoDocument)).toEqual([
      'layer:adjust',
    ]);
    const { ports, drawn } = windowFor(100);
    const light = await photoLight(photo, ports);
    expect(drawn).toHaveLength(1);
    const plain = await photoLight(EMPTY, windowFor(100 * 2 ** 0.2).ports);
    expect(light).toBeCloseTo(plain ?? 0, 1);
  });

  it('sets the darker photo’s exposure so it comes out as bright, as one edit', async () => {
    const reference = (await photoLight(EMPTY, windowFor(160).ports)) ?? 0;
    const dark = add(EMPTY, 'layer:adjust', { values: { contrast: 12 } });
    const { ports } = windowFor(80);
    const flow = await matchExposureFlow(dark, reference, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(dark, []);
    const matched = after(dark, edit);
    // The same Adjust, its exposure set, its other values kept.
    expect(tools(matched)).toEqual(['layer:adjust']);
    expect(matched.steps[0].id).toBe(dark.steps[0].id);
    expect(matched.steps[0].values.contrast).toBe(12);
    expect(exposureOf(matched)).toBe(flow.matched.exposure);
    expect(edit?.key).toBeUndefined();
    expect(edit?.label).toBe('Match total exposure');
    // Within a twentieth of a stop.
    const now = (await photoLight(matched, ports)) ?? 0;
    expect(Math.abs(now - reference)).toBeLessThan(0.05);
    expect(Math.abs(flow.matched.off)).toBeLessThan(0.05);
    expect(flow.matched.from).toBe(0);
  });

  it('adds the photo’s own Adjust under its layers when it has none, and darkens too', async () => {
    const reference = (await photoLight(EMPTY, windowFor(60).ports)) ?? 0;
    const photo = add(EMPTY, 'layer:text');
    const { ports } = windowFor(150);
    const flow = await matchExposureFlow(photo, reference, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const matched = after(photo, flow.make(photo, []));
    expect(tools(matched)).toEqual([
      'layer:adjust',
      'layer:board',
      'layer:text',
    ]);
    expect(matched.steps[0].groupId).toBeUndefined();
    expect(flow.matched.exposure).toBeLessThan(0);
  });

  it('follows what it measured when highlights clip, and says what is left when the range runs out', async () => {
    // Half the picture near white: brightening clips it, so the usual slope
    // falls short and the flow tries again.
    const reference = (await photoLight(EMPTY, windowFor(200, 250).ports)) ?? 0;
    const { ports, drawn } = windowFor(90, 240);
    const flow = await matchExposureFlow(EMPTY, reference, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(drawn.length).toBeGreaterThan(2);
    expect(Math.abs(flow.matched.off)).toBeLessThan(0.05);

    const black = await photoLight(EMPTY, windowFor(255).ports);
    const far = await matchExposureFlow(EMPTY, black ?? 0, windowFor(2).ports);
    if (isFlowProblem(far)) throw new Error(far.problem);
    expect(far.matched.exposure).toBe(100);
    expect(far.matched.off).toBeLessThan(-1);
  });

  it('has nothing to do when the photo matches already, or shows nothing', async () => {
    const { ports } = windowFor(120);
    const light = (await photoLight(EMPTY, ports)) ?? 0;
    const flow = await matchExposureFlow(EMPTY, light, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(flow.make(EMPTY, [])).toBeNull();
    expect(setExposure(EMPTY, 0)).toBeNull();

    const clear: ExposurePorts = {
      measure: async () => ({
        width: 1,
        height: 1,
        data: new Uint8ClampedArray(4),
      }),
    };
    expect(lightKey(new Uint8ClampedArray(4))).toBeNull();
    expect(await matchExposureFlow(EMPTY, light, clear)).toEqual({
      problem: 'nothing',
    });
  });
});
