import { describe, expect, test } from 'vitest';

import {
  developRawEdit,
  documentAssets,
  RAW_TOOL,
  rawStep,
  resizeCanvas,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

describe('Camera RAW', () => {
  test('develops from the camera data first of all, then changes only what is given', () => {
    const texted = layered(EMPTY, 'layer:text', { values: { text: 'Hi' } });
    const sized = resizeCanvas(
      texted.photo,
      { width: 100, height: 100 },
      {
        width: 120,
        height: 100,
      },
    );
    if (!sized) throw new Error('not sized');
    const photo = after(texted.photo, sized);
    expect(developRawEdit(photo, null, { exposure: -1 })).toBeNull();

    const made = developRawEdit(photo, 'camera-data', { exposure: -1 });
    if (!made) throw new Error('not developed');
    const developed = after(photo, made);
    expect(developed.steps[0].toolId).toBe(RAW_TOOL);
    expect(developed.steps[0].values).toMatchObject({
      linear: 'camera-data',
      exposure: -1,
      auto: true,
      temperature: 0,
    });
    expect(documentAssets(developed)).toContain('camera-data');

    const warmer = developRawEdit(developed, null, { temperature: 30 });
    if (!warmer) throw new Error('not changed');
    const next = after(developed, warmer);
    expect(warmer.result).toBe(made.result);
    expect(next.steps.filter((step) => step.toolId === RAW_TOOL)).toHaveLength(
      1,
    );
    expect(rawStep(next)?.values).toMatchObject({
      exposure: -1,
      temperature: 30,
    });
    expect(developRawEdit(next, null, {})).toBeNull();
  });
});
