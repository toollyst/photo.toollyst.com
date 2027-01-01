import type { PhotoDocument, Step } from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import { registerPlatform } from '@photo/editor/platform';
import {
  getLayerSpec,
  layerSchema,
  normalizeValue,
  type PathData,
  type PropSpec,
} from '@photo/engine';
import { layerVariants, stepName } from '@photo/engine-tools';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import {
  FILTER_GROUPS,
  misfiled,
  tilesOf,
} from '../src/features/add-items/model/filters';
import { noteRecent } from '../src/features/add-items/model/recent';
import {
  STARTS_NAMED,
  startValues,
} from '../src/features/add-items/model/starts';

// The edits, not their pictures: there is no worker here.
vi.stubGlobal(
  'Worker',
  class {
    postMessage() {}
    addEventListener() {}
    removeEventListener() {}
    terminate() {}
  },
);

const { ADD_TABS, addItem, itemById, recentItems } = await import(
  '../src/features/add-items'
);

// What a layer added opens is by the window's size.
Object.assign(globalThis, { window: { innerWidth: 1280, innerHeight: 800 } });

/** What docs/build/02-screens.md gives this tab. */
const KINDS = [
  'clouds',
  'custom',
  'deinterlace',
  'displace',
  'distort',
  'filter',
  'flame',
  'gallery',
  'glitch',
  'halftone',
  'lens-flare',
  'lighting',
  'mirror',
  'ntsc',
  'offset',
  'picture-frame',
  'pixelate',
  'shear',
  'sketch',
  'stylize',
  'svg-filter',
  'tree',
];

const filters = ADD_TABS.find(({ id }) => id === 'filters');
if (!filters) throw new Error('no Filters tab');

const step = (id: string, toolId: string): Step => ({
  id,
  toolId,
  values: {},
  enabled: true,
});
/** Two adjustments, the lower one selected. */
const DOCUMENT: PhotoDocument = {
  steps: [step('low', 'layer:curve'), step('high', 'layer:hue')],
  groups: {},
  selection: { kind: 'step', stepId: 'low' },
};
const now = () => usePhotoStore.getState().photos.p;

const open = (width: number, height: number, document = DOCUMENT) =>
  usePhotoStore.setState({
    photos: {
      p: {
        id: 'p',
        name: 'p.png',
        source: { blob: new Blob(), url: '', width, height },
        ...document,
      } as Photo,
    },
    order: ['p'],
    activeId: 'p',
    undoStack: {},
    redoStack: {},
  });

let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  registerPlatform({
    settings: {
      get: (key: string) => kept.get(key) ?? null,
      set: (key: string, value: string) => void kept.set(key, value),
    },
  } as unknown as Parameters<typeof registerPlatform>[0]);
  open(800, 600);
});

describe('the Filters tab', () => {
  test('has everything its layers do, each once, and no other tab has any', () => {
    expect(misfiled(FILTER_GROUPS)).toEqual([]);
    expect([...new Set(filters.items.map(({ kind }) => kind))].sort()).toEqual(
      KINDS,
    );
    expect(filters.items).toHaveLength(133);
    expect(new Set(filters.items.map(({ id }) => id)).size).toBe(133);
    const elsewhere = ADD_TABS.filter(({ id }) => id !== 'filters')
      .flatMap(({ items }) => items)
      .filter(({ kind }) => KINDS.includes(kind ?? ''));
    expect(elsewhere).toEqual([]);
    expect(filters.groups?.flatMap(({ items }) => items)).toEqual(
      filters.items,
    );
  });

  test('an option left out of the headings, or under two, is told', () => {
    const without = (part: string) =>
      FILTER_GROUPS.map((group) => ({
        ...group,
        of: group.of.filter((each) => each !== part),
      }));
    expect(misfiled(without('gallery/Stylize'))).toEqual([
      'gallery:glowing-edges',
    ]);
    expect(misfiled(without('mirror'))).toHaveLength(5);
    expect(
      misfiled([
        ...FILTER_GROUPS,
        { id: 'twice', name: 'Twice', of: ['gallery/Stylize'] },
      ]),
    ).toEqual(['gallery:glowing-edges']);
  });

  test('every tile lays its one layer right over the selected one, called as the tile, and one undo takes it back', async () => {
    for (const item of filters.items) {
      // A thing of its own, on a layer of its own (below).
      if (item.on === 'placed') continue;
      open(800, 600);
      expect(await addItem('p', item), item.id).toBe(true);
      const { steps, selection } = now();
      expect(
        steps.map(({ id }) => id),
        item.id,
      ).toEqual(['low', steps[1].id, 'high']);
      const [, added] = steps;
      expect(selection).toEqual({ kind: 'step', stepId: added.id });
      expect(added.toolId).toBe(`layer:${item.kind}`);
      expect(stepName(added)).toBe(item.name);
      usePhotoStore.getState().undo('p');
      expect(now().steps).toEqual(DOCUMENT.steps);
      expect(now().selection).toEqual(DOCUMENT.selection);
    }
  });

  test('a tree, a frame and a flame go on a layer of their own, on top, called as the tile', async () => {
    const things = filters.items.filter(({ on }) => on === 'placed');
    expect(things).toHaveLength(28);
    for (const item of things) {
      open(800, 600);
      expect(await addItem('p', item), item.id).toBe(true);
      const { steps, selection, groups } = now();
      const added = steps.at(-1) as Step;
      expect(steps.slice(0, 2)).toEqual(DOCUMENT.steps);
      expect(selection, item.id).toEqual({ kind: 'step', stepId: added.id });
      expect(added.toolId).toBe(`layer:${item.kind}`);
      expect(stepName(added)).toBe(item.name);
      expect(groups[added.groupId ?? '']?.board).toBe(true);
      usePhotoStore.getState().undo('p');
      expect(now().steps).toEqual(DOCUMENT.steps);
    }
  });

  test('a flame added with a shape picked burns along its outline', async () => {
    const box = { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 };
    const shape: Step = {
      ...step('ring', 'layer:shape'),
      values: { shape: 'rect', placement: box },
    };
    open(800, 600, {
      steps: [shape],
      groups: {},
      selection: { kind: 'step', stepId: 'ring' },
    });
    const along = itemById('effect:flame:along');
    expect(along && (await addItem('p', along))).toBe(true);
    const flame = now().steps.at(-1) as Step;
    const [{ closed, points }] = flame.values.path as PathData;
    expect(closed).toBe(true);
    expect(points.map(({ x, y }) => `${x} ${y}`).sort()).toEqual([
      '0.25 0.25',
      '0.25 0.75',
      '0.75 0.25',
      '0.75 0.75',
    ]);
  });

  test('starts with sizes grown to the photo, within what the layer takes', () => {
    for (const long of [1, 1000, 1001, 6000, 30_000]) {
      for (const group of FILTER_GROUPS) {
        for (const { kind, variant } of tilesOf(group)) {
          const spec = getLayerSpec(kind);
          const schema = spec ? layerSchema(spec) : {};
          const values = startValues(kind, variant?.value, long);
          for (const [prop, value] of Object.entries(values)) {
            const at = `${kind}:${variant?.value} ${prop} at ${long}`;
            const of: PropSpec = schema[prop];
            expect(of, at).toBeDefined();
            expect(normalizeValue(of, value), at).toEqual(value);
          }
        }
      }
    }
    const at = (long: number, kind: string, option?: string) =>
      startValues(kind, option, long);
    // A photo no larger than the layer's own start is right for: as it is.
    expect(at(1000, 'gallery', 'watercolor')).toEqual({});
    expect(at(1000, 'displace')).toEqual({});
    expect(at(6000, 'gallery', 'watercolor')).toEqual({ size: 24 });
    expect(at(30_000, 'gallery', 'watercolor')).toEqual({ size: 30 });
    expect(at(6000, 'stylize', 'oil')).toEqual({ brush: 30 });
    // Smaller, its strokes hardly show on 24 MP.
    expect(at(6000, 'gallery', 'crosshatch')).toEqual({ size: 16 });
    expect(at(6000, 'stylize', 'edges')).toEqual({});
    expect(at(6000, 'displace')).toEqual({ horizontal: 60, vertical: 60 });
    // Weak at any size: stronger from the start.
    expect(at(10, 'distort', 'zigzag')).toEqual({ amount: 100 });
    expect(at(6000, 'custom')).toEqual({});
  });

  test('the starts name only what is on the tab, the detail effects and the blurs', () => {
    const effects = ['sharpen', 'high-pass', 'median', 'blur'];
    const keys = new Set(
      [...KINDS, ...effects].flatMap((kind) => [
        kind,
        ...layerVariants(kind).map(({ value }) => `${kind}:${value}`),
      ]),
    );
    expect(STARTS_NAMED.filter((key) => !keys.has(key))).toEqual([]);
  });

  test('goes on a large photo with the size for it, after its crop', async () => {
    open(6000, 4000);
    const oil = itemById('effect:stylize:oil');
    if (!oil) throw new Error('no Oil paint');
    await addItem('p', oil);
    expect(now().steps[1].values).toMatchObject({ method: 'oil', brush: 30 });
    open(6000, 4000);
    usePhotoStore.getState().edit('p', (photo) => ({
      label: 'Crop',
      steps: [
        {
          ...step('crop', 'layer:crop'),
          values: { area: { x: 0, y: 0, width: 0.5, height: 0.5 } },
        },
        ...photo.steps,
      ],
      selection: photo.selection,
      result: undefined,
    }));
    await addItem('p', oil);
    expect(now().steps[2].values).toMatchObject({ method: 'oil', brush: 15 });
  });

  test('sharpening and specks start as far as a large photo needs; High pass sharpens at once', async () => {
    const at = async (id: string, side: number) => {
      open(side, side / 2);
      const item = itemById(`effect:${id}`);
      if (!item) throw new Error(`no ${id}`);
      await addItem('p', item);
      return now().steps.find(({ toolId }) => toolId === `layer:${id}`)?.values;
    };
    expect(await at('sharpen', 6000)).toMatchObject({ radius: 3 });
    expect(await at('high-pass', 6000)).toMatchObject({
      radius: 9,
      blend: 'overlay',
    });
    expect(await at('median', 6000)).toMatchObject({ radius: 6 });
    expect(await at('sharpen', 1000)).toMatchObject({ radius: 1 });
    expect(await at('high-pass', 1000)).toMatchObject({ blend: 'overlay' });
  });

  test('what was one tile, kept as used last, is what its layer starts as', () => {
    noteRecent('effect:blur');
    noteRecent('effect:gallery');
    noteRecent('adjustment:filter');
    noteRecent('effect:gallery:watercolor');
    noteRecent('effect:halftone');
    noteRecent('effect:gone');
    expect(recentItems().map(({ name }) => name)).toEqual([
      'Halftone',
      'Watercolor',
      'Film',
      'Gaussian blur',
    ]);
  });
});
