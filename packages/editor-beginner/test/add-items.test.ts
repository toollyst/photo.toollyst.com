import { layMasked } from '@photo/doc';
import { getLayerSpec, layerSchema, normalizeValue } from '@photo/engine';
import { layerMenu, layerTools, layerVariants } from '@photo/engine-tools';
import { describe, expect, test } from 'vitest';
import { ADD_ITEMS, ADD_TABS } from '../src/features/add-items';
import { ELSEWHERE } from '../src/features/add-items/model/elsewhere';
import { NO_PICTURE, SAMPLES } from '../src/features/add-items/model/samples';
import { WORDS } from '../src/features/add-items/model/words';

/** The layers of a tab, each once however many things it does. */
const kindsOn = (id: string) => [
  ...new Set(
    ADD_TABS.find((tab) => tab.id === id)?.items.map((item) => item.kind),
  ),
];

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

  test('with a part of the photo selected, every one that changes the picture goes on that alone, or says it goes on the whole photo', () => {
    const changes = ['adjustments', 'effects', 'filters', 'images'].flatMap(
      (id) => ADD_TABS.find((tab) => tab.id === id)?.items ?? [],
    );
    // What is laid on it as itself, wherever it is put: one tile for each
    // tree, frame and flame.
    const drawn = ['flame', 'tree', 'picture-frame'];
    const placed = changes.filter(({ on }) => on === 'placed');
    expect(
      new Set(
        placed
          .filter(({ kind }) => drawn.includes(`${kind}`))
          .map((i) => i.kind),
      ),
    ).toEqual(new Set(drawn));
    expect(
      placed
        .filter(({ kind }) => !drawn.includes(`${kind}`))
        .map(({ id }) => id),
    ).toEqual([
      'image:file',
      'image:photo',
      'image:paste',
      'image:brush',
      'image:board',
    ]);
    // What says it can is one a mask can be put on, itself or its layer.
    const EMPTY = { steps: [], groups: {}, selection: { kind: 'source' } };
    for (const { id, kind, on } of ADD_ITEMS) {
      if (on !== 'here') continue;
      const made = layMasked(
        EMPTY as unknown as Parameters<typeof layMasked>[0],
        {
          toolId: `layer:${kind}`,
          mask: { kind: 'pixels', assetId: 'mask' },
          index: 0,
        },
        [],
      );
      expect(
        made?.steps.filter(({ values }) => values.maskImage === 'mask'),
        id,
      ).toHaveLength(1);
      expect(getLayerSpec(kind as string)?.role, id).toBe('pixel');
    }
    // Those that need all of the photo, by name.
    expect(
      changes.filter(({ on }) => on === 'whole').map(({ id }) => id),
    ).toEqual([
      'adjustment:raw',
      'adjustment:lens-correction',
      'adjustment:wide-angle',
      'adjustment:denoise',
      'adjustment:deblur',
      'effect:blur:depth',
      'image:cutout',
      'image:frame',
      'image:size',
      'image:framing',
      'image:trim',
      'image:content-aware-scale',
    ]);
  });

  test('adjustments, effects and filters are the menu’s, but Repeat and Matting, beside Camera RAW and what a model does', () => {
    const onFilters = new Set(kindsOn('filters'));
    const rest = (label: string) =>
      menuKinds(label).filter((kind) => !onFilters.has(kind));
    expect(kindsOn('adjustments')).toEqual([
      'raw',
      ...rest('Adjustment'),
      'colorize',
      'denoise',
      'deblur',
    ]);
    expect(kindsOn('effects')).toEqual(
      rest('Effect').filter((kind) => kind !== 'repeat' && kind !== 'matting'),
    );
    expect(
      [
        ...kindsOn('adjustments'),
        ...kindsOn('effects'),
        ...onFilters,
        'repeat',
        'matting',
      ].sort(),
    ).toEqual(
      [
        ...menuKinds('Adjustment'),
        ...menuKinds('Effect'),
        'raw',
        'colorize',
        'denoise',
        'deblur',
      ].sort(),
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
    // Of a layer, or of one thing it does.
    const kinds = new Set(sheetKinds);
    const does = new Set(
      [...kinds].flatMap((kind) =>
        layerVariants(kind).map(({ value }) => `${kind}:${value}`),
      ),
    );
    expect(
      Object.keys(WORDS).filter((key) => !kinds.has(key) && !does.has(key)),
    ).toEqual([]);
  });

  test('a tile’s picture is drawn with values its layer has', () => {
    const kinds = new Set(
      ADD_ITEMS.flatMap((item) => (item.preview ? item.kind : [])),
    );
    for (const [key, values] of Object.entries(SAMPLES)) {
      // A layer, or one of the things a filter does.
      const [kind, option] = key.split(':');
      expect(kinds.has(kind), key).toBe(true);
      if (option) {
        expect(
          layerVariants(kind).map(({ value }) => value),
          key,
        ).toContain(option);
      }
      const spec = getLayerSpec(kind);
      const schema = spec ? layerSchema(spec) : {};
      for (const [prop, value] of Object.entries(values)) {
        expect(schema[prop], `${key}.${prop}`).toBeDefined();
        expect(normalizeValue(schema[prop], value), `${key}.${prop}`).toEqual(
          value,
        );
      }
    }
    expect([...NO_PICTURE].filter((kind) => kinds.has(kind))).toEqual([]);
  });

  test('Image size, what frames, trims or squeezes the photo, Colorize and AI noise reduction keep their icon: a picture would take a model, or the photo itself', () => {
    const items = ADD_ITEMS.filter((item) =>
      [
        'resize',
        'framing',
        'trim',
        'content-aware-scale',
        'colorize',
        'denoise',
        'deblur',
      ].includes(item.kind ?? ''),
    );
    expect(items.map((item) => item.name)).toEqual([
      'Image size',
      'Product photo frame',
      'Trim',
      'Content-aware scale',
      'Colorize',
      'AI noise reduction',
      'Shake reduction',
    ]);
    expect(items.filter((item) => item.preview || !item.icon)).toEqual([]);
    expect(ELSEWHERE['S-34']).toEqual(['upscale']);
  });
});
