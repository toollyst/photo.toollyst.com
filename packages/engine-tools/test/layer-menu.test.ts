import { layerSpecs } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { layerMenu } from '../src';

const kindsIn = (label: string) =>
  layerMenu
    .find((group) => group.label === label)
    ?.items.map((item) => item.toolId.slice('layer:'.length)) ?? [];

describe('the Add layer menu', () => {
  test('offers what is laid over a photo and set by its values alone', () => {
    expect(kindsIn('Adjustment')).toEqual(
      expect.arrayContaining(['balance', 'match']),
    );
    expect(kindsIn('Effect')).toEqual(
      expect.arrayContaining([
        'pixelate',
        'halftone',
        'sketch',
        'glitch',
        'mirror',
      ]),
    );
  });

  test('names each entry for people, once', () => {
    const items = layerMenu.flatMap((group) => group.items);
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
    // A kind without a look would go by its code name.
    expect(items.filter((item) => item.name in layerSpecs)).toEqual([]);
  });
});
