import { describe, expect, test } from 'vitest';

import {
  documentAssets,
  type Edit,
  fixScene,
  isSceneProblem,
  type Known,
  type PhotoDocument,
  readDocument,
  readScene,
  rebaseDraft,
  removeFromScene,
  type Scene,
  type SceneLayer,
  type SceneProblem,
  saveComp,
  savedDocument,
} from '../src';
import { after, EMPTY } from './fixtures';

const model = <T>(value: T, sure = 0.8): Known<T> => ({
  value,
  sure,
  from: 'model',
  by: 'depth-model',
});

const layer = (id: string, more: Partial<SceneLayer> = {}): SceneLayer => ({
  id,
  kind: model('surface' as const),
  name: model(id),
  ...more,
});

const READING: Scene = {
  camera: {
    horizon: model({ x: 0.5, y: 0.41, angle: -1 }),
    fov: model(63),
    vanishing: [
      { ...model({ x: 0.5, y: 0.41, axis: 'depth' as const }), id: 'v1' },
      {
        ...model({ x: 0, y: 1, far: true as const, axis: 'up' as const }),
        id: 'v-up',
      },
    ],
    traces: {
      noise: { ...model({ r: 0.01, g: 0.008, b: 0.012 }), from: 'measure' },
    },
  },
  lights: [
    {
      ...model({
        azimuth: 250,
        altitude: 18,
        softness: 0.3,
        basis: 'shadows' as const,
      }),
      id: 'sun',
    },
  ],
  layers: [
    layer('ground', {
      depth: model({ near: 2, far: 400, in: 'm' as const }),
      material: model({ name: 'gravel', grain: 3 }),
      matte: model('matte-ground'),
    }),
    layer('walker', { kind: model('object' as const), order: model(2) }),
    layer('walker-shadow', {
      kind: model('effect' as const),
      effect: model('shadow' as const),
      of: model('walker'),
    }),
  ],
};

/** The document after an edit that must be one. */
const done = (
  photo: PhotoDocument,
  made: Edit<unknown> | SceneProblem | null,
) => {
  if (isSceneProblem(made)) throw new Error(made.problem);
  return after(photo, made);
};

const read = () => done(EMPTY, readScene(EMPTY, READING));

/** The document after reading again; as it was when that changes nothing. */
const readAgain = (photo: PhotoDocument, reading: Scene) => {
  const made = readScene(photo, reading);
  return made ? done(photo, made) : photo;
};

describe('the scene', () => {
  test('a reading goes in as one edit, the layers untouched', () => {
    const made = readScene(EMPTY, READING);
    expect(made && !isSceneProblem(made) ? made.label : null).toBe(
      'Read the scene',
    );
    const now = done(EMPTY, made);
    expect(now.scene).toEqual(READING);
    expect(now.steps).toEqual([]);
    expect(readScene(now, READING)).toBeNull();
  });

  test('reading again replaces what a model said but keeps what a person set', () => {
    const fixed = done(
      read(),
      fixScene(read(), {
        camera: { horizon: { x: 0.5, y: 0.5, angle: 0 } },
        layers: [{ id: 'ground', name: 'path' }],
      }),
    );
    const again = done(
      fixed,
      readScene(fixed, {
        camera: {
          horizon: model({ x: 0.5, y: 0.3, angle: 2 }),
          fov: model(60),
        },
        layers: [
          layer('ground', {
            depth: model({ near: 3, far: 380, in: 'm' as const }),
          }),
        ],
      }),
    );
    expect(again.scene?.camera?.horizon).toEqual({
      value: { x: 0.5, y: 0.5, angle: 0 },
      sure: 1,
      from: 'person',
    });
    expect(again.scene?.camera?.fov?.value).toBe(60);
    const ground = again.scene?.layers?.find((each) => each.id === 'ground');
    expect(ground?.name).toMatchObject({ value: 'path', from: 'person' });
    expect(ground?.depth?.value).toEqual({ near: 3, far: 380, in: 'm' });
    expect(ground?.material?.value.name).toBe('gravel');
  });

  test('a kind, an effect and its source a person set stay when read again', () => {
    const fixed = done(
      read(),
      fixScene(read(), {
        layers: [
          { id: 'walker', kind: 'surface' },
          { id: 'walker-shadow', effect: 'reflection' },
        ],
      }),
    );
    const again = readAgain(fixed, READING);
    const byId = (id: string) =>
      again.scene?.layers?.find((each) => each.id === id);
    expect(byId('walker')?.kind).toMatchObject({
      value: 'surface',
      from: 'person',
    });
    expect(byId('walker-shadow')?.effect).toMatchObject({
      value: 'reflection',
      from: 'person',
    });
  });

  test('what a person took out stays out when read again; a camera value set to none stays none', () => {
    const removed = done(
      read(),
      removeFromScene(read(), ['walker', 'v1', 'sun']),
    );
    const none = done(removed, fixScene(removed, { camera: { fov: null } }));
    const again = readAgain(none, READING);
    expect(again.scene?.layers?.map((each) => each.id)).toEqual(['ground']);
    expect(again.scene?.camera?.vanishing?.map((point) => point.id)).toEqual([
      'v-up',
    ]);
    expect(again.scene?.lights).toBeUndefined();
    expect(again.scene?.camera?.fov).toEqual({
      value: null,
      sure: 1,
      from: 'person',
    });
  });

  test('what the agent took out may be read again', () => {
    const removed = done(read(), removeFromScene(read(), ['walker'], 'agent'));
    const again = done(removed, readScene(removed, READING));
    expect(again.scene?.layers?.map((each) => each.id)).toContain('walker');
  });

  test('a person’s depth keeps its unit when a reading changes the unit', () => {
    const fixed = done(
      read(),
      fixScene(read(), {
        layers: [{ id: 'ground', depth: { near: 1, far: 300, in: 'm' } }],
      }),
    );
    const again = done(
      fixed,
      readScene(fixed, {
        layers: [
          layer('ground', {
            depth: model({ near: 0, far: 1, in: 'relative' as const }),
          }),
          layer('walker', {
            depth: model({ near: 0.1, far: 0.12, in: 'relative' as const }),
          }),
        ],
      }),
    );
    const depth = (id: string) =>
      again.scene?.layers?.find((each) => each.id === id)?.depth?.value;
    expect(depth('ground')).toEqual({ near: 1, far: 300, in: 'm' });
    expect(depth('walker')).toEqual({ near: 0.1, far: 0.12, in: 'relative' });
  });

  test('a fix, saved and opened again, is all there; a bad one is turned away at the edit', () => {
    const fixed = done(
      read(),
      fixScene(read(), {
        camera: {
          lens: null,
          focus: { distance: 30, near: 12, far: 90, in: 'm' },
        },
        layers: [
          { id: 'ground', plane: [2, 0, 0, 0, 2, 0, 0, 0, 2], name: 'path' },
        ],
      }),
    );
    const back = readDocument(JSON.parse(JSON.stringify(savedDocument(fixed))));
    expect(back.scene).toEqual(fixed.scene);
    // The plane is kept with its last value 1.
    expect(back.scene?.layers?.[0].plane?.value).toEqual([
      1, 0, 0, 0, 1, 0, 0, 0, 1,
    ]);
    for (const bad of [
      { camera: { fov: 0 } },
      { camera: { focus: { distance: 3, near: 5, far: 4, in: 'm' as const } } },
      { camera: { traces: { compression: { quality: 120, block: 8 } } } },
      {
        lights: [
          { azimuth: 10, altitude: 10, softness: 2, basis: 'sky' as const },
        ],
      },
      { layers: [{ id: 'ground', plane: [1, 2, 3, 2, 4, 6, 0, 0, 1] }] },
      { layers: [{ id: 'ground', name: 'x'.repeat(201) }] },
    ]) {
      expect(isSceneProblem(fixScene(fixed, bad))).toBe(true);
    }
    expect(
      isSceneProblem(readScene(EMPTY, { camera: { fov: model(-4) } })),
    ).toBe(true);
  });

  test('keys it does not know are left out', () => {
    const made = done(
      EMPTY,
      readScene(EMPTY, {
        camera: { fov: { ...model(50), extra: 1 } as Known<number> },
        layers: [{ ...layer('a'), stray: true } as SceneLayer],
      }),
    );
    expect(JSON.stringify(made.scene)).not.toMatch(/extra|stray/);
  });

  test('one thing a reading names twice is kept once, the first', () => {
    const now = done(
      EMPTY,
      readScene(EMPTY, {
        layers: [
          layer('a'),
          layer('', {}),
          { ...layer('a'), name: model('second') },
        ],
      }),
    );
    expect(now.scene?.layers).toEqual([layer('a')]);
    const kept = JSON.parse(JSON.stringify(savedDocument(now)));
    kept.scene.layers.push({ ...layer('a'), name: model('again') });
    expect(readDocument(kept).scene?.layers).toEqual([layer('a')]);
  });

  test('an effect whose layer is gone goes too, and the effects of that effect', () => {
    const withEcho = done(
      read(),
      fixScene(read(), {
        layers: [
          { kind: 'effect', effect: 'glow', of: 'walker-shadow', name: 'echo' },
        ],
      }),
    );
    const gone = done(withEcho, removeFromScene(withEcho, ['walker']));
    expect(gone.scene?.layers?.map((each) => each.id)).toEqual(['ground']);
    // A reading without the walker takes its shadow, even one a person named.
    const named = done(
      read(),
      fixScene(read(), {
        layers: [{ id: 'walker-shadow', name: 'her shadow' }],
      }),
    );
    const without = done(
      named,
      readScene(named, { layers: [layer('ground')] }),
    );
    expect(without.scene?.layers?.map((each) => each.id)).toEqual(['ground']);
  });

  test('an effect it does not know is not taken as one', () => {
    const kept = JSON.parse(JSON.stringify(savedDocument(read())));
    kept.scene.layers[2].effect = model('sparkle');
    const back = readDocument(kept).scene?.layers?.[2];
    expect(back?.id).toBe('walker-shadow');
    expect(back?.effect).toBeUndefined();
  });

  test('a value set to none compares the same whatever its keys’ order', () => {
    const one = done(read(), fixScene(read(), { camera: { lens: null } }));
    const kept = JSON.parse(JSON.stringify(savedDocument(one)));
    const { value, from, sure } = kept.scene.camera.lens;
    kept.scene.camera.lens = { sure, from, value };
    expect(fixScene(readDocument(kept), { camera: { lens: null } })).toBeNull();
  });

  test('dragging is one undo while it goes; a reading brings its mattes', () => {
    const made = fixScene(
      read(),
      { camera: { horizon: { x: 0.4, y: 0.5, angle: 3 } } },
      { key: 'drag-horizon', live: true },
    );
    expect(made).toMatchObject({ key: 'drag-horizon', live: true });
    const blob = new Blob(['m']);
    const reading = readScene(EMPTY, READING, { 'matte-ground': blob });
    expect(reading).toMatchObject({ assets: { 'matte-ground': blob } });
    expect(documentAssets(read())).toEqual(['matte-ground']);
  });

  test('a proposal of a reading comes onto what the person changed meanwhile', () => {
    const base = EMPTY;
    const draft = read();
    const comp = saveComp(base, { name: 'A' });
    const now = after(base, comp);
    const merged = rebaseDraft(base, draft, now);
    expect(merged?.scene).toEqual(READING);
    expect(merged?.comps).toEqual(now.comps);
  });

  test('nothing to fix, or a layer that is not there, is no edit', () => {
    expect(
      fixScene(read(), { layers: [{ id: 'nope', name: 'x' }] }),
    ).toBeNull();
    expect(
      fixScene(read(), { camera: { vanishing: [{ id: 'nope', x: 0, y: 0 }] } }),
    ).toBeNull();
    expect(
      isSceneProblem(fixScene(read(), { layers: [{ name: 'no kind' }] })),
    ).toBe(true);
    expect(fixScene(read(), {})).toBeNull();
    // The same value said by a person is a change: it is theirs now.
    expect(fixScene(read(), { camera: { fov: 63 } })).not.toBeNull();
  });
});
