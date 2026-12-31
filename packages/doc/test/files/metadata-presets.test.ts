import { describe, expect, test } from 'vitest';

import {
  changeInfo,
  NO_INFO,
  presetChange,
  readMetadataPreset,
  withMetadataPreset,
  withoutMetadataPreset,
} from '../../src';

describe('metadata presets', () => {
  test('keep what is often said: texts, stars, a label and keywords to add', () => {
    const preset = readMetadataPreset({
      name: '  Studio  ',
      change: {
        creator: 'Sangwon',
        copyright: '© 2026 Sangwon',
        rating: 3,
        label: 'blue',
        keywords: ['studio', 'Studio', ''],
        flag: 'pick',
        location: { lat: 1, lon: 2 },
      },
    });
    // Flags and places are not what a preset says.
    expect(preset).toEqual({
      name: 'Studio',
      change: {
        rating: 3,
        label: 'blue',
        creator: 'Sangwon',
        copyright: '© 2026 Sangwon',
        addKeywords: ['studio'],
      },
    });
    const said = changeInfo(
      { ...NO_INFO, keywords: ['portrait'], creator: 'Someone' },
      preset?.change ?? {},
    );
    expect(said).toMatchObject({
      keywords: ['portrait', 'studio'],
      creator: 'Sangwon',
      rating: 3,
    });
    expect(readMetadataPreset({ name: 'Empty', change: {} })).toBe(null);
    expect(readMetadataPreset({ name: ' ', change: { rating: 2 } })).toBe(null);
    expect(presetChange({ caption: '  ' })).toBe(null);
  });

  test('one by a name: saved again in its place, removed', () => {
    const a = { name: 'A', change: { rating: 1 } };
    const b = { name: 'B', change: { rating: 2 } };
    const again = { name: 'a', change: { rating: 5 } };
    expect(withMetadataPreset([a, b], again)).toEqual([again, b]);
    expect(withMetadataPreset([a], b)).toEqual([a, b]);
    expect(withoutMetadataPreset([a, b], ' b ')).toEqual([a]);
    expect(withoutMetadataPreset([a], 'C')).toBe(null);
  });
});
