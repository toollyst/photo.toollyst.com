import { getLayerSpec, layerSchema, normalizeValue } from '@photo/engine';
import { layerMenu, layerTools } from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';

import { ADD_ITEMS, ADD_TABS } from '../src/features/add-items';
import { ELSEWHERE } from '../src/features/add-items/model/elsewhere';
import { NO_PICTURE, SAMPLES } from '../src/features/add-items/model/samples';
import { WORDS } from '../src/features/add-items/model/words';

const kindsOn = (id: string) =>
  ADD_TABS.find((tab) => tab.id === id)?.items.map((item) => item.kind) ?? [];

const menuKinds = (label: string) =>
  layerMenu
    .find((group) => group.label === label)
    ?.items.map((item) => item.toolId.slice('layer:'.length)) ?? [];

/** The layers with no place to be added, or two. */
function misplaced(inSheet: Iterable<string>, elsewhere: readonly string[]) {
  const sheet = new Set(inSheet);
  return layerTools
    .map((tool) => tool.id.slice('layer:'.length))
    .filter(
      (kind) =>
        Number(sheet.has(kind)) +
          elsewhere.filter((each) => each === kind).length !==
        1,
    );
}

const sheetKinds = ADD_ITEMS.flatMap((item) => item.kind ?? []);
const elsewhere = Object.values(ELSEWHERE).flat();

describe('what the Add sheet offers', () => {
  test('every engine layer is in the sheet or on another screen, never both', () => {
    expect(misplaced(sheetKinds, elsewhere)).toEqual([]);
    expect(new Set(sheetKinds).size + elsewhere.length).toBe(layerTools.length);
    // The check itself: one left out, one in both.
    expect(
      misplaced(
        sheetKinds.filter((kind) => kind !== 'blur'),
        elsewhere,
      ),
    ).toEqual(['blur']);
    expect(misplaced(sheetKinds, [...elsewhere, 'blur'])).toEqual(['blur']);
  });

  test('adjustments and effects are the menu’s, but Repeat and Matting, between Camera RAW and Colorize', () => {
    expect(kindsOn('adjustments')).toEqual([
      'raw',
      ...menuKinds('Adjustment'),
      'colorize',
    ]);
    expect(kindsOn('effects')).toEqual(
      menuKinds('Effect').filter(
        (kind) => kind !== 'repeat' && kind !== 'matting',
      ),
    );
    expect(menuKinds('Effect')).toEqual(
      expect.arrayContaining(['repeat', 'matting']),
    );
  });

  test('each has its own id, and words to be found by', () => {
    expect(new Set(ADD_ITEMS.map((item) => item.id)).size).toBe(
      ADD_ITEMS.length,
    );
    expect(
      ADD_ITEMS.filter((item) => item.kind && !item.words).map(
        (item) => item.id,
      ),
    ).toEqual([]);
    const kinds = new Set(sheetKinds);
    expect(Object.keys(WORDS).filter((kind) => !kinds.has(kind))).toEqual([]);
  });

  test('a tile’s picture is drawn with values its layer has', () => {
    const kinds = new Set(
      ADD_ITEMS.flatMap((item) => (item.preview ? item.kind : [])),
    );
    for (const [kind, values] of Object.entries(SAMPLES)) {
      expect(kinds.has(kind), kind).toBe(true);
      const spec = getLayerSpec(kind);
      const schema = spec ? layerSchema(spec) : {};
      for (const [key, value] of Object.entries(values)) {
        expect(schema[key], `${kind}.${key}`).toBeDefined();
        expect(normalizeValue(schema[key], value), `${kind}.${key}`).toEqual(
          value,
        );
      }
    }
    expect([...NO_PICTURE].filter((kind) => kinds.has(kind))).toEqual([]);
  });

  test('Image size, the frame and Colorize keep their icon: a picture would download a model', () => {
    const items = ADD_ITEMS.filter((item) =>
      ['resize', 'framing', 'colorize'].includes(item.kind ?? ''),
    );
    expect(items.map((item) => item.name)).toEqual([
      'Image size',
      'Product photo frame',
      'Colorize',
    ]);
    expect(items.filter((item) => item.preview || !item.icon)).toEqual([]);
    expect(ELSEWHERE['S-34']).toEqual(['upscale']);
  });
});
