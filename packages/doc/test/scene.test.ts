import { describe, expect, test } from 'vitest';

import {
  documentAssets,
  fixScene,
  type Known,
  readDocument,
  readScene,
  removeFromScene,
  type Scene,
  type SceneLayer,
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
  kind: 'surface',
  name: model(id),
  ...more,
});

const READING: Scene = {
  depthIn: 'm',
  camera: {
    horizon: model({ left: 0.42, right: 0.4 }),
    fov: model(63),
    vanishing: [{ ...model({ x: 0.5, y: 0.41 }), id: 'v1' }],
    traces: {
      noise: { ...model({ r: 0.01, g: 0.008, b: 0.012 }), from: 'measure' },
    },
  },
  layers: [
    layer('ground', {
      depth: model({ near: 2, far: 400 }),
      material: model({ name: 'gravel', grain: 3 }),
      matte: model('matte-ground'),
    }),
    layer('walker', { kind: 'object', order: model(2) }),
    {
      ...layer('walker-shadow'),
      kind: 'effect',
      effect: 'shadow',
      of: 'walker',
    },
  ],
};

describe('the scene', () => {
  test('a reading goes in as one edit, the layers untouched', () => {
    const made = readScene(EMPTY, READING);
    expect(made?.label).toBe('Read the scene');
    const now = after(EMPTY, made);
    expect(now.scene).toEqual(READING);
    expect(now.steps).toEqual([]);
    expect(readScene(now, READING)).toBeNull();
  });

  test('reading again replaces what a model said but keeps what a person set', () => {
    const read = after(EMPTY, readScene(EMPTY, READING));
    const fixed = after(
      read,
      fixScene(read, {
        camera: { horizon: { left: 0.5, right: 0.5 } },
        layers: [{ id: 'ground', name: 'path' }],
      }),
    );
    const again = after(
      fixed,
      readScene(fixed, {
        camera: { horizon: model({ left: 0.3, right: 0.3 }), fov: model(60) },
        layers: [layer('ground', { depth: model({ near: 3, far: 380 }) })],
      }),
    );
    expect(again.scene?.camera?.horizon).toEqual({
      value: { left: 0.5, right: 0.5 },
      sure: 1,
      from: 'person',
    });
    expect(again.scene?.camera?.fov?.value).toBe(60);
    const ground = again.scene?.layers?.find((each) => each.id === 'ground');
    expect(ground?.name).toMatchObject({ value: 'path', from: 'person' });
    expect(ground?.depth?.value).toEqual({ near: 3, far: 380 });
    // What the reading left out goes back to what it said before.
    expect(ground?.material?.value.name).toBe('gravel');
  });

  test('layers a new reading no longer has go, unless a person corrected them', () => {
    const read = after(EMPTY, readScene(EMPTY, READING));
    const fixed = after(
      read,
      fixScene(read, { layers: [{ id: 'walker', name: 'the woman' }] }),
    );
    const again = after(fixed, readScene(fixed, { layers: [layer('ground')] }));
    expect(again.scene?.layers?.map((each) => each.id)).toEqual([
      'ground',
      'walker',
    ]);
  });

  test('a vanishing point a person placed stays; the model’s are read again', () => {
    const read = after(EMPTY, readScene(EMPTY, READING));
    const placed = fixScene(read, {
      camera: { vanishing: [{ x: 1.8, y: 0.4 }] },
    });
    const [id] = placed?.result ?? [];
    const fixed = after(read, placed);
    const again = after(
      fixed,
      readScene(fixed, {
        camera: { vanishing: [{ ...model({ x: 0.55, y: 0.4 }), id: 'v2' }] },
      }),
    );
    expect(
      again.scene?.camera?.vanishing?.map((point) => [point.id, point.value.x]),
    ).toEqual([
      [id, 1.8],
      ['v2', 0.55],
    ]);
  });

  test('a fix by the agent says so and how sure', () => {
    const read = after(EMPTY, readScene(EMPTY, READING));
    const now = after(
      read,
      fixScene(read, { by: 'agent', sure: 0.6, camera: { fov: 70 } }),
    );
    expect(now.scene?.camera?.fov).toEqual({
      value: 70,
      sure: 0.6,
      from: 'agent',
    });
    // The agent's judgement is read again like a model's.
    const again = after(now, readScene(now, { camera: { fov: model(65) } }));
    expect(again.scene?.camera?.fov?.value).toBe(65);
  });

  test('a point is dragged by id, and a layer is added with its kind and name', () => {
    const read = after(EMPTY, readScene(EMPTY, READING));
    const dragged = after(
      read,
      fixScene(read, {
        camera: { vanishing: [{ id: 'v1', x: 0.52, y: 0.43 }] },
      }),
    );
    expect(dragged.scene?.camera?.vanishing).toEqual([
      { value: { x: 0.52, y: 0.43 }, sure: 1, from: 'person', id: 'v1' },
    ]);
    const made = fixScene(read, {
      layers: [{ kind: 'object', name: 'lamp', depth: { near: 40, far: 41 } }],
    });
    expect(made?.label).toBe('Add to the scene');
    const [id] = made?.result ?? [];
    expect(after(read, made).scene?.layers?.at(-1)).toMatchObject({
      id,
      kind: 'object',
      name: { value: 'lamp', from: 'person' },
      depth: { value: { near: 40, far: 41 } },
    });
  });

  test('nothing to fix, or a layer that is not there, is no edit', () => {
    const read = after(EMPTY, readScene(EMPTY, READING));
    expect(fixScene(read, { layers: [{ id: 'nope', name: 'x' }] })).toBeNull();
    expect(
      fixScene(read, { camera: { vanishing: [{ id: 'nope', x: 0, y: 0 }] } }),
    ).toBeNull();
    expect(fixScene(read, { layers: [{ name: 'no kind' }] })).toBeNull();
    expect(fixScene(read, {})).toBeNull();
  });

  test('removing a layer takes the effects it leaves with it', () => {
    const read = after(EMPTY, readScene(EMPTY, READING));
    const now = after(read, removeFromScene(read, ['walker', 'v1']));
    expect(now.scene?.layers?.map((each) => each.id)).toEqual(['ground']);
    expect(now.scene?.camera?.vanishing).toBeUndefined();
    expect(removeFromScene(now, ['walker'])).toBeNull();
  });

  test('its mattes are assets the document keeps', () => {
    const read = after(EMPTY, readScene(EMPTY, READING));
    expect(documentAssets(read)).toEqual(['matte-ground']);
  });

  test('saved and read back as it was; what is malformed is left out', () => {
    const read = after(EMPTY, readScene(EMPTY, READING));
    const kept = JSON.parse(JSON.stringify(savedDocument(read)));
    expect(readDocument(kept).scene).toEqual(READING);
    kept.scene.camera.fov.sure = 2;
    kept.scene.camera.horizon.from = 'guess';
    kept.scene.layers[0].plane = { value: [1, 0, 0], sure: 1, from: 'model' };
    kept.scene.layers[1].kind = 'thing';
    const back = readDocument(kept).scene;
    expect(back?.camera?.fov).toBeUndefined();
    expect(back?.camera?.horizon).toBeUndefined();
    expect(back?.layers?.map((each) => each.id)).toEqual([
      'ground',
      'walker-shadow',
    ]);
    expect(back?.layers?.[0].plane).toBeUndefined();
  });
});
