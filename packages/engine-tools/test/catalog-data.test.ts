import { getLayerSpec, layerSchema, normalizeValue } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { textPresets } from '../src';

describe('text presets', () => {
  const spec = getLayerSpec('text');
  if (!spec) throw new Error('No text layer.');
  const schema = layerSchema(spec);

  test('set only text values, each one valid as it is', () => {
    for (const preset of textPresets) {
      for (const [key, value] of Object.entries(preset.values)) {
        const prop = schema[key];
        expect(prop, `${preset.id}.${key}`).toBeDefined();
        expect(normalizeValue(prop, value), `${preset.id}.${key}`).toEqual(
          value,
        );
      }
    }
  });

  test('are placed by hand, each with its own id', () => {
    expect(new Set(textPresets.map((preset) => preset.id)).size).toBe(
      textPresets.length,
    );
    for (const preset of textPresets) {
      expect(preset.values.position).toBe('free');
    }
  });
});
