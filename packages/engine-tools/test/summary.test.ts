import { getLayerSpec, layerSchema } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { getTool, shownNumber } from '../src';

const t = (text: string, values?: Record<string, unknown>) =>
  text.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key]));

/** A layer's row summary with these values over its defaults. */
function summary(kind: string, values: Record<string, unknown> = {}) {
  const spec = getLayerSpec(kind);
  const tool = getTool(`layer:${kind}`);
  if (!spec || !tool?.summarize) throw new Error(`no ${kind}`);
  const defaults = Object.fromEntries(
    Object.entries(layerSchema(spec)).map(([key, prop]) => [key, prop.default]),
  );
  return tool.summarize({ ...defaults, ...values }, t);
}

describe('a layer’s summary', () => {
  test('says what a layer that acts at its defaults does, never "No change"', () => {
    expect(summary('upscale')).toBe('2×');
    expect(summary('framing')).toBe('1:1');
    expect(summary('cutout')).toBe('Transparent');
    expect(summary('denoise')).toBe('strength 100%');
    expect(summary('colorize')).toBe('Auto color image');
    expect(summary('harmonize')).toBe('strength 50%');
  });

  test('lists what changed once something did', () => {
    expect(summary('upscale', { factor: '4' })).toBe('4×');
    expect(summary('framing', { margin: 10 })).toBe('margin 10%');
  });

  test('is "No change" for a layer that does nothing at its defaults', () => {
    expect(summary('adjust')).toBe('No change');
  });

  test('reads a length a crop left with many digits in as many as fit', () => {
    expect(summary('blur', { radius: 266.666667 })).toBe('strength 266.67%');
  });
});

test.each([
  [266.666667, 266.67],
  [45.333333, 45.333],
  [-45.333333, -45.33],
  [-0.123456, -0.123],
  [0.012345, 0.0123],
  [6666.66667, 6666.7],
  [0.0005, 0.0005],
  [1234567, 1234567],
  [40, 40],
])('%d reads as %d', (value, shown) => {
  expect(shownNumber(value)).toBe(shown);
});
