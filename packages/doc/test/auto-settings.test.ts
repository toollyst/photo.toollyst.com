import { AUTO_LIGHT, lightKey } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  autoSettingsFlow,
  type ExposurePorts,
  isFlowProblem,
  type PhotoDocument,
  setAutoValues,
} from '../src';
import { add, after, EMPTY, tools } from './fixtures';

/** The photo's own Adjust's value `key`, 0 when none. */
const adjustOf = (document: Pick<PhotoDocument, 'steps'>, key: string) =>
  Number(
    document.steps.find((step) => step.toolId === 'layer:adjust')?.values[
      key
    ] ?? 0,
  );

/**
 * A window that draws a dim, blue-cast photo as Adjust makes it: encoded
 * values doubled every 50 of exposure, temperature moving red up and blue
 * down by 0.4 a unit. Tone's values are left out of the drawing.
 */
function windowFor() {
  let drawn = 0;
  const ports: ExposurePorts = {
    measure: async (document) => {
      drawn++;
      const gain = 2 ** (adjustOf(document, 'exposure') / 50);
      const warm = adjustOf(document, 'temperature') * 0.4;
      const data = new Uint8ClampedArray(16 * 4);
      for (let i = 0; i < 16; i++) {
        const level = i < 8 ? 30 : 70;
        data.set(
          [level * gain + warm, level * gain, (level + 20) * gain - warm, 255],
          i * 4,
        );
      }
      return { width: 4, height: 4, data };
    },
  };
  return { ports, count: () => drawn };
}

describe('Auto', () => {
  it('sets the photo’s own Adjust and Tone from what it shows, one undo, the same twice', async () => {
    const { ports, count } = windowFor();
    const photo = add(EMPTY, 'layer:text');
    const flow = await autoSettingsFlow(photo, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(count()).toBeLessThanOrEqual(6);
    expect(flow.values.temperature).toBeGreaterThan(10);
    expect(flow.values.exposure).toBeGreaterThan(20);
    const made = flow.make(photo, []);
    expect(made?.label).toBe('Auto');
    const done = after(photo, made);
    // Under the text, as the photo's own; the text stays selected.
    expect(tools(done)).toEqual([
      'layer:adjust',
      'layer:tone',
      'layer:board',
      'layer:text',
    ]);
    expect(done.selection).toEqual(photo.selection);
    const drawn = await ports.measure(done, 256);
    expect(Math.abs((lightKey(drawn.data) ?? 0) - AUTO_LIGHT)).toBeLessThan(
      0.3,
    );
    // Gray, at the exposure Auto brought it to.
    const [r, , b] = drawn.data.slice(36, 40);
    expect(Math.abs(b - r)).toBeLessThan(3);

    // Measured with Auto's values at zero: the same again, nothing to do.
    const again = await autoSettingsFlow(done, ports);
    if (isFlowProblem(again)) throw new Error(again.problem);
    expect(again.values).toEqual(flow.values);
    expect(again.make(done, [])).toBeNull();
  });

  it('finds the same in gray and in color: the photo’s own color steps aren’t measured', async () => {
    const { ports } = windowFor();
    const drawn: string[][] = [];
    const watched: ExposurePorts = {
      measure: async (document, side) => {
        drawn.push(document.steps.map(({ toolId }) => toolId));
        return ports.measure(document, side);
      },
    };
    const own = (toolId: string, values = {}) => ({
      id: `${toolId}-${Object.keys(values)}`,
      toolId,
      values,
      enabled: true,
    });
    const photo: PhotoDocument = {
      ...EMPTY,
      steps: [
        own('layer:black-white'),
        own('layer:lut'),
        own('layer:mixer'),
        own('layer:point-color'),
        own('layer:point-color', { hue: 9 }),
        own('layer:color-grading', { mask: 'subject' }),
        own('layer:curve'),
        own('layer:color-grading'),
      ],
    };
    const gray = await autoSettingsFlow(photo, watched);
    const color = await autoSettingsFlow(EMPTY, ports);
    if (isFlowProblem(gray) || isFlowProblem(color)) throw new Error('no Auto');
    expect(gray.values).toEqual(color.values);
    for (const tools of drawn) {
      // What is on a part of the photo is drawn: it isn't the photo's own.
      const set = ['layer:adjust', 'layer:tone'];
      expect(tools.filter((tool) => !set.includes(tool))).toEqual([
        'layer:color-grading',
        'layer:curve',
      ]);
    }
  });

  it('sets only the white balance when asked', async () => {
    const { ports } = windowFor();
    const flow = await autoSettingsFlow(EMPTY, ports, ['white-balance']);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(Object.keys(flow.values).sort()).toEqual(['temperature', 'tint']);
    expect(tools(after(EMPTY, flow.make(EMPTY, [])))).toEqual(['layer:adjust']);
  });

  it('says so when nothing shows', async () => {
    const ports: ExposurePorts = {
      measure: async () => ({
        width: 1,
        height: 1,
        data: new Uint8ClampedArray(4),
      }),
    };
    expect(await autoSettingsFlow(EMPTY, ports)).toEqual({
      problem: 'nothing',
    });
    expect(setAutoValues(EMPTY, {})).toBeNull();
  });
});
