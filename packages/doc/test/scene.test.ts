import { describe, expect, test } from 'vitest';

import {
  documentAssets,
  type Edit,
  fixScene,
  isSceneProblem,
  type Known,
  type PhotoDocument,
  pixelsToScene,
  readDocument,
  readScene,
  rebaseDraft,
  removeFromScene,
  type Scene,
  type SceneLayer,
  type SceneProblem,
  saveComp,
  savedDocument,
  sceneOf,
  sceneToPixels,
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
      removeFromScene(read(), [{ id: 'walker' }, { id: 'v1' }, { id: 'sun' }]),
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
    const removed = done(
      read(),
      removeFromScene(read(), [{ id: 'walker' }], 'agent'),
    );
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
    const gone = done(withEcho, removeFromScene(withEcho, [{ id: 'walker' }]));
    expect(gone.scene?.layers?.map((each) => each.id)).toEqual(['ground']);
    // Only what the person named is marked as taken out by them.
    expect(gone.scene?.removed).toEqual([{ id: 'walker', what: 'layer' }]);
  });

  test('a reading without the layer an effect a person corrected comes from keeps both, and marks nothing', () => {
    const named = done(
      read(),
      fixScene(read(), {
        layers: [{ id: 'walker-shadow', name: 'her shadow' }],
      }),
    );
    const without = readAgain(named, { layers: [layer('ground')] });
    expect(without.scene?.layers?.map((each) => each.id)).toEqual([
      'ground',
      'walker',
      'walker-shadow',
    ]);
    expect(without.scene?.removed).toBeUndefined();
    // A kept file whose corrected effect lost its layer drops it, unmarked.
    const kept = JSON.parse(JSON.stringify(savedDocument(named)));
    kept.scene.layers.splice(1, 1);
    expect(readDocument(kept).scene?.layers?.map((each) => each.id)).toEqual([
      'ground',
    ]);
    expect(readDocument(kept).scene?.removed).toBeUndefined();
  });

  test('a reading of a part keeps the rest: an effect whose layer the document still has stays', () => {
    const named = done(
      read(),
      fixScene(read(), { layers: [{ id: 'walker', name: 'Ana' }] }),
    );
    const shadowOnly = done(
      named,
      readScene(named, {
        layers: [
          layer('ground'),
          layer('walker-shadow', {
            kind: model('effect' as const),
            effect: model('shadow' as const),
            of: model('walker'),
          }),
        ],
      }),
    );
    expect(shadowOnly.scene?.layers?.map((each) => each.id)).toEqual([
      'ground',
      'walker-shadow',
      'walker',
    ]);
    // A reading of the camera alone leaves the layers and lights.
    const cameraOnly = done(
      read(),
      readScene(read(), { camera: { fov: model(70) } }),
    );
    expect(cameraOnly.scene?.layers).toEqual(read().scene?.layers);
    expect(cameraOnly.scene?.lights).toEqual(read().scene?.lights);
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

  test('a kept scene of the wrong shape loses only the bad piece, never throws', () => {
    const light = READING.lights?.[0];
    const fov = READING.camera?.fov;
    const good = layer('ground');
    expect(sceneOf({ layers: 'x', lights: [light] }).lights).toEqual([light]);
    expect(sceneOf({ camera: 5, layers: [good] }).layers).toEqual([good]);
    expect(sceneOf({ camera: { vanishing: {}, fov } }).camera).toEqual({ fov });
    expect(sceneOf({ removed: 1, layers: [good] }).layers).toEqual([good]);
    expect(sceneOf({ lights: { id: 'a' }, camera: { traces: 3 } })).toEqual({});
  });

  test('what a model says the usual way goes in: angles turned round, infinity, many points, a fisheye', () => {
    const points = Array.from({ length: 1500 }, (_, i) => ({
      x: i / 1499,
      y: 0.9,
    }));
    const now = done(
      EMPTY,
      readScene(EMPTY, {
        camera: {
          horizon: model({ x: 0.5, y: 0.4, angle: 120 }),
          fov: model(200),
          focus: model({
            distance: null,
            near: 8,
            far: null,
            in: 'm' as const,
          }),
        },
        lights: [
          {
            ...model({
              azimuth: -90,
              altitude: 30,
              softness: 0.2,
              basis: 'sun' as const,
            }),
            id: 'sun',
          },
        ],
        layers: [
          layer('sky', {
            depth: model({ near: 500, far: Infinity, in: 'm' as const }),
            material: model({ name: 'cloud', direction: 200 }),
            ground: model(points),
            plane: model([1, 0, 0, 0, 0, 1, 0, 1, 0]),
          }),
        ],
      }),
    );
    const camera = now.scene?.camera;
    expect(camera?.horizon?.value?.angle).toBe(-60);
    expect(camera?.fov?.value).toBe(200);
    expect(camera?.focus?.value).toEqual({
      distance: null,
      near: 8,
      far: null,
      in: 'm',
    });
    expect(now.scene?.lights?.[0].value.azimuth).toBe(270);
    const sky = now.scene?.layers?.[0];
    expect(sky?.depth?.value.far).toBeNull();
    expect(sky?.material?.value.direction).toBe(20);
    expect(sky?.ground?.value).toHaveLength(1000);
    expect(sky?.ground?.value[0]).toEqual(points[0]);
    expect(sky?.ground?.value[999]).toEqual(points[1499]);
    // Its last value 0: kept as given, only checked it can be undone.
    expect(sky?.plane?.value).toEqual([1, 0, 0, 0, 0, 1, 0, 1, 0]);
    // What is truly broken is still turned away.
    expect(
      isSceneProblem(readScene(EMPTY, { camera: { fov: model(Number.NaN) } })),
    ).toBe(true);
    expect(
      isSceneProblem(readScene(EMPTY, { camera: { fov: model(360) } })),
    ).toBe(true);
  });

  test('angles and directions are in the picture’s pixels, so a wide picture keeps them as they look', () => {
    const size = { width: 3000, height: 2000 };
    // The diagonal of a 3:2 picture is 33.7° in pixels, not 45°.
    const corner = sceneToPixels({ x: 1, y: 1 }, size);
    expect(corner).toEqual({ x: 3000, y: 2000 });
    expect((Math.atan2(corner.y, corner.x) * 180) / Math.PI).toBeCloseTo(
      33.69,
      2,
    );
    expect(pixelsToScene(corner, size)).toEqual({ x: 1, y: 1 });
    // A far vanishing point along it is kept as that pixel direction.
    const now = done(
      EMPTY,
      readScene(EMPTY, {
        camera: {
          vanishing: [
            { ...model({ ...corner, far: true as const }), id: 'diagonal' },
          ],
        },
      }),
    );
    const far = now.scene?.camera?.vanishing?.[0].value;
    expect(far?.x).toBeCloseTo(3 / Math.hypot(3, 2), 6);
    expect(far?.y).toBeCloseTo(2 / Math.hypot(3, 2), 6);
  });

  test('how much a scene holds has one limit, and taking out a long chain of effects is quick', () => {
    const chain = (n: number, root = true) =>
      Array.from({ length: n }, (_, i) =>
        i === 0 && root
          ? layer('l0')
          : layer(`l${i}`, {
              kind: model('effect' as const),
              of: model(`l${i - 1}`),
            }),
      );
    expect(sceneOf({ layers: chain(100_000) }).layers).toHaveLength(4096);
    expect(sceneOf({ layers: chain(100_000, false) }).layers).toBeUndefined();
    expect(isSceneProblem(readScene(EMPTY, { layers: chain(4097) }))).toBe(
      true,
    );
    const long = done(EMPTY, readScene(EMPTY, { layers: chain(4096) }));
    const gone = done(long, removeFromScene(long, [{ id: 'l0' }]));
    expect(gone.scene?.layers).toBeUndefined();
    expect(gone.scene?.removed).toEqual([{ id: 'l0', what: 'layer' }]);
    const lights = Array.from({ length: 64 }, (_, i) => ({
      ...model({
        azimuth: i,
        altitude: 10,
        softness: 0.5,
        basis: 'sky' as const,
      }),
      id: `light-${i}`,
    }));
    const full = done(EMPTY, readScene(EMPTY, { lights }));
    expect(
      isSceneProblem(
        fixScene(full, {
          lights: [{ azimuth: 1, altitude: 1, softness: 0, basis: 'sun' }],
        }),
      ),
    ).toBe(true);
  });

  test('a person may give back what they took out; the agent’s taking out leaves no mark; marks know what they were', () => {
    const removed = done(
      read(),
      removeFromScene(read(), [{ id: 'walker' }, { id: 'sun' }]),
    );
    expect(removed.scene?.removed).toEqual([
      { id: 'walker', what: 'layer' },
      { id: 'sun', what: 'light' },
    ]);
    const back = done(
      removed,
      fixScene(removed, { restore: [{ id: 'walker' }] }),
    );
    expect(back.scene?.removed).toEqual([{ id: 'sun', what: 'light' }]);
    expect(
      readAgain(back, READING).scene?.layers?.map((each) => each.id),
    ).toContain('walker');
    expect(fixScene(back, { restore: [{ id: 'walker' }] })).toBeNull();
    expect(
      isSceneProblem(
        fixScene(removed, { by: 'agent', restore: [{ id: 'walker' }] }),
      ),
    ).toBe(true);
    // A light taken out does not keep out a layer of the same id.
    const sameId = done(
      removed,
      readScene(removed, { layers: [layer('sun')] }),
    );
    expect(sameId.scene?.layers?.map((each) => each.id)).toContain('sun');
    const byAgent = done(
      read(),
      removeFromScene(read(), [{ id: 'walker' }], 'agent'),
    );
    expect(byAgent.scene?.removed).toBeUndefined();
  });

  test('dragging a vanishing point or a light keeps what was not dragged', () => {
    const dragged = done(
      read(),
      fixScene(read(), {
        camera: { vanishing: [{ id: 'v-up', x: 0.1, y: 1 }] },
        lights: [{ id: 'sun', azimuth: 200 }],
      }),
    );
    const up = dragged.scene?.camera?.vanishing?.find(
      (point) => point.id === 'v-up',
    );
    expect(up?.value.far).toBe(true);
    expect(up?.value.axis).toBe('up');
    expect(Math.hypot(up?.value.x ?? 0, up?.value.y ?? 0)).toBeCloseTo(1, 9);
    expect(dragged.scene?.lights?.[0]).toMatchObject({
      value: { azimuth: 200, altitude: 18, softness: 0.3, basis: 'shadows' },
      from: 'person',
    });
    const plain = done(
      dragged,
      fixScene(dragged, {
        camera: {
          vanishing: [{ id: 'v-up', x: 0.2, y: 0.3, far: false, axis: null }],
        },
      }),
    );
    expect(
      plain.scene?.camera?.vanishing?.find((point) => point.id === 'v-up')
        ?.value,
    ).toEqual({ x: 0.2, y: 0.3 });
  });
  test('a reading of a part keeps the layer its effects come from, even one only a model read', () => {
    const shadowOnly = readAgain(read(), {
      layers: [
        layer('ground'),
        layer('walker-shadow', {
          kind: model('effect' as const),
          effect: model('shadow' as const),
          of: model('walker'),
        }),
      ],
    });
    expect(shadowOnly.scene?.layers?.map((each) => each.id)).toEqual([
      'ground',
      'walker-shadow',
      'walker',
    ]);
  });

  test('turning a vanishing point to a direction or back needs where it is', () => {
    expect(
      isSceneProblem(
        fixScene(read(), {
          camera: { vanishing: [{ id: 'v-up', far: false }] },
        }),
      ),
    ).toBe(true);
    expect(
      isSceneProblem(
        fixScene(read(), { camera: { vanishing: [{ id: 'v1', far: true }] } }),
      ),
    ).toBe(true);
    // Said again as it is, it needs nothing more.
    expect(
      isSceneProblem(
        fixScene(read(), {
          camera: { vanishing: [{ id: 'v-up', far: true, axis: 'depth' }] },
        }),
      ),
    ).toBe(false);
  });

  test('at a limit, what a person set is kept first, and nothing of theirs is let go quietly', () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => layer(`m${i}`));
    const full = done(EMPTY, readScene(EMPTY, { layers: many(4096) }));
    const named = done(
      full,
      fixScene(full, { layers: [{ id: 'm4095', name: 'mine' }] }),
    );
    // A reading of as many others, with the person's: too many together.
    const others = Array.from({ length: 4096 }, (_, i) => layer(`n${i}`));
    expect(isSceneProblem(readScene(named, { layers: others }))).toBe(true);
    // A kept file of too many keeps the person's.
    const kept = JSON.parse(JSON.stringify(savedDocument(named)));
    kept.scene.layers = [...others, ...kept.scene.layers];
    const back = readDocument(kept).scene?.layers ?? [];
    expect(back).toHaveLength(4096);
    expect(back.map((each) => each.id)).toContain('m4095');
    // At the limit of marks, taking out more is turned away.
    const marked = done(
      full,
      removeFromScene(
        full,
        many(4096).map((each) => ({ id: each.id })),
      ),
    );
    expect(marked.scene?.removed).toHaveLength(4096);
    const withMore = done(marked, readScene(marked, { layers: [layer('z')] }));
    expect(isSceneProblem(removeFromScene(withMore, [{ id: 'z' }]))).toBe(true);
    expect(removeFromScene(withMore, [{ id: 'z' }], 'agent')).not.toBeNull();
  });

  test('taking out and giving back say what: the same id of another kind stays', () => {
    const both = done(
      EMPTY,
      readScene(EMPTY, {
        layers: [layer('x')],
        lights: [
          {
            ...model({
              azimuth: 1,
              altitude: 1,
              softness: 0,
              basis: 'sun' as const,
            }),
            id: 'x',
          },
        ],
      }),
    );
    const noLight = done(
      both,
      removeFromScene(both, [{ id: 'x', what: 'light' }]),
    );
    expect(noLight.scene?.layers?.map((each) => each.id)).toEqual(['x']);
    expect(noLight.scene?.lights).toBeUndefined();
    expect(noLight.scene?.removed).toEqual([{ id: 'x', what: 'light' }]);
    expect(
      fixScene(noLight, { restore: [{ id: 'x', what: 'layer' }] }),
    ).toBeNull();
    // Without what, every kind of that id.
    const none = done(both, removeFromScene(both, [{ id: 'x' }]));
    expect(none.scene?.removed).toEqual([
      { id: 'x', what: 'layer' },
      { id: 'x', what: 'light' },
    ]);
    const lightBack = done(
      none,
      fixScene(none, { restore: [{ id: 'x', what: 'light' }] }),
    );
    expect(lightBack.scene?.removed).toEqual([{ id: 'x', what: 'layer' }]);
  });
});
