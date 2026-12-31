import { orderFaces } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, faceAt } from '../../testing';
import { connectAgent } from '../connect';

const LEFT = faceAt(0.3, 0.5, 0.2);
const RIGHT = faceAt(0.7, 0.45, 0.2);

const steps = (window: ReturnType<typeof createMemoryWindow>) =>
  (window.drafts.get('beach.jpg') ?? window.committed.get('beach.jpg'))
    ?.steps ?? [];

describe('faces', () => {
  test('get_scene numbers the faces left to right, with their boxes', async () => {
    const window = createMemoryWindow();
    window.faces.set('beach.jpg', [RIGHT, LEFT]);
    const { call } = await connectAgent(window);
    const { data } = await call('get_scene', { photoId: null });
    expect(data.faces).toHaveLength(2);
    expect(data.faces[0]).toMatchObject({ face: 1, box: { x: 0.2 } });
    expect(data.faces[1].box.x).toBeCloseTo(0.6, 3);
  });

  test('get_scene lists the people when asked, numbered from 1', async () => {
    const window = createMemoryWindow();
    const box = (x: number) => ({ x, y: 0.1, width: 0.2, height: 0.8 });
    window.people.set('beach.jpg', [
      { box: box(0.1), face: 1 },
      { box: box(0.6), face: null },
    ]);
    const { call } = await connectAgent(window);
    expect((await call('get_scene', { photoId: null })).data.people).toBe(
      undefined,
    );
    const { data } = await call('get_scene', { photoId: null, people: true });
    expect(data.people).toEqual([
      { person: 1, box: box(0.1) },
      { person: 2, box: box(0.6) },
    ]);
  });

  test('says when there is no face', async () => {
    const { call } = await connectAgent(createMemoryWindow());
    expect((await call('get_scene', { photoId: null })).data).toMatchObject({
      faces: [],
      note: 'No face was found.',
    });
  });

  test('reshape_face proposes a face layer with the settings, then more of them', async () => {
    const window = createMemoryWindow();
    window.faces.set('beach.jpg', [LEFT, RIGHT]);
    const { call } = await connectAgent(window);
    // No one is told apart there: it says so, and does it all the same.
    const alone = await call('reshape_face', {
      photoId: null,
      face: 1,
      set: { width: -10 },
    });
    expect(alone.data.note).toContain('bends with them');
    const { box } = orderFaces([RIGHT])[0];
    window.people.set('beach.jpg', [{ box, face: 0, head: box }]);
    const made = await call('reshape_face', {
      photoId: null,
      face: 2,
      set: { width: -25, jawline: -20 },
    });
    expect(made.data).toMatchObject({
      changed: true,
      proposed: true,
      settings: { width: -25, jawline: -20 },
    });
    expect(made.data.moves).toMatch(
      /^outline \d+(\.\d)?%(, \w+ \d+(\.\d)?%)* of the face width$/,
    );
    expect(made.data.note).toBeUndefined();
    // The face's points stay in the document, not in what the agent reads.
    expect(made.text).not.toMatch(/points/);
    const stepId = made.data.stepId as string;
    expect(
      steps(window).find((step) => step.id === stepId)?.values.points,
    ).toEqual(RIGHT);

    const more = await call('reshape_face', {
      photoId: null,
      face: 2,
      by: { width: -20, smile: 40 },
    });
    expect(more.data).toMatchObject({
      stepId,
      settings: { width: -45, jawline: -20, smile: 40 },
      note: expect.stringContaining('±30'),
    });
    expect(
      steps(window).filter((step) => step.toolId === 'layer:face'),
    ).toHaveLength(2);
    const scene = await call('get_scene', { photoId: null });
    expect(scene.data.faces[1]).toMatchObject({
      stepId,
      settings: { smile: 40 },
    });
    const layers = await call('get_photo', { photoId: null, detail: 'layers' });
    expect(layers.text).not.toContain(String(RIGHT[0]));
  });

  test('reshape_face smooths the skin in the same face layer, with no moves', async () => {
    const window = createMemoryWindow();
    window.faces.set('beach.jpg', [LEFT]);
    const { call } = await connectAgent(window, 'auto');
    const shaped = await call('reshape_face', {
      photoId: null,
      face: 1,
      set: { skin: 50 },
    });
    expect(shaped.data).toMatchObject({ settings: { skin: 50 } });
    expect(shaped.data.moves).toBeUndefined();
    expect(shaped.data.note).toBeUndefined();
    const softer = await call('reshape_face', {
      photoId: null,
      face: 1,
      set: { texture: 70, width: -20 },
    });
    expect(softer.data).toMatchObject({
      stepId: shaped.data.stepId,
      settings: { skin: 50, texture: 70, width: -20 },
      moves: expect.stringContaining('outline'),
    });
  });

  test('says how many faces there are when the one asked for is not there', async () => {
    const window = createMemoryWindow();
    window.faces.set('beach.jpg', [LEFT]);
    const { attempt } = await connectAgent(window);
    const missing = await attempt('reshape_face', {
      photoId: null,
      face: 2,
      set: { eyeSize: 20 },
    });
    expect(missing.result.isError).toBe(true);
    expect(missing.text).toContain('1 face was found');
  });

  test('help("faces") says how words become settings', async () => {
    const { help } = await connectAgent(createMemoryWindow());
    const words = await help('faces');
    expect(words).toContain('조금, 살짝 25');
    expect(words).toContain('do both in one run');
    expect(words).toContain('width −A, jawline −0.8A');
    expect(words).toContain('피부 보정 50');
    expect(await help('reshapeFace')).toContain('help("faces")');
  });
});

describe('models', () => {
  test('lists the items, and keeps one by the person’s leave', async () => {
    const window = createMemoryWindow();
    const { call, attempt } = await connectAgent(window, 'auto');
    const { data } = await call('models', {});
    expect(data.items[0]).toMatchObject({
      item: 'faces',
      features: ['Face-Aware Liquify', 'Smooth Skin'],
      state: 'downloads when first used',
    });
    expect(data.items[0].model).toContain('Apache-2.0, 3.8 MB');
    expect(
      (await call('manage_model', { item: 'faces', action: 'download' })).data,
    ).toMatchObject({ state: 'on this device' });
    const missing = await attempt('manage_model', {
      item: 'nothing',
      action: 'remove',
    });
    expect(missing.text).toContain('There is no model item nothing');
  });

  test('removing a model needs permission to change things directly', async () => {
    const { attempt } = await connectAgent(createMemoryWindow(), 'propose');
    const denied = await attempt('manage_model', {
      item: 'faces',
      action: 'remove',
    });
    expect(denied.result.isError).toBe(true);
    expect(denied.text).toContain('Not allowed');
  });
});
