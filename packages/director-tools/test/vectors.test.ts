import { BOARD_TOOL } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../testing';
import { connectAgent } from './connect';

const steps = (window: MemoryWindow, photoId = 'beach.jpg') =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps ?? [];

const LINE = [
  {
    closed: false,
    points: [
      { x: 0, y: 0, in: null, out: null },
      { x: 1, y: 1, in: null, out: null },
    ],
  },
];

describe('text into shapes', () => {
  test('to_path makes a path of text in a Google font', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Sale', font: 'g:Inter', color: '#ff0000' },
      layerId: null,
    });
    const made = await call('layer', {
      photoId: null,
      id: added.data.stepId,
      action: 'to_path',
      name: null,
      with: null,
    });
    expect(made.data).toMatchObject({
      changed: true,
      did: 'Convert text to shapes',
    });
    const path = steps(window).find((step) => step.id === made.data.pathId);
    expect(path?.toolId).toBe('layer:path');
    expect(path?.values).toMatchObject({
      fill: '#ff0000',
      fillRule: 'nonzero',
    });
    // A box for each letter, from the window's stand-in outlines.
    expect(path?.values.path).toHaveLength(4);
  });

  test('says why text in a device font can’t become shapes', async () => {
    const { call } = await connectAgent(createMemoryWindow(), 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Sale', font: 'sans' },
      layerId: null,
    });
    await expect(
      call('layer', {
        photoId: null,
        id: added.data.stepId,
        action: 'to_path',
        name: null,
        with: null,
      }),
    ).rejects.toThrow(/Google font/);
  });
});

describe('edit_path', () => {
  async function path(window: MemoryWindow) {
    const agent = await connectAgent(window, 'auto');
    const added = await agent.call('add_layer', {
      photoId: null,
      toolId: 'layer:path',
      values: {
        path: LINE,
        placement: { x: 0.1, y: 0.1, width: 0.3, height: 0.3, rotation: 0 },
      },
      layerId: null,
    });
    return { ...agent, id: added.data.stepId as string };
  }

  const args = (stepId: string, more: Record<string, unknown>) => ({
    photoId: null,
    stepId,
    subpath: null,
    point: null,
    with: null,
    ...more,
  });

  test('adds a point, cuts there and joins the ends again', async () => {
    const window = createMemoryWindow();
    const { call, id } = await path(window);
    const added = await call(
      'edit_path',
      args(id, { action: 'add_point', point: 0 }),
    );
    expect(added.data).toMatchObject({
      changed: true,
      did: 'Add point',
      stepId: id,
    });
    const step = () => steps(window).find((each) => each.id === id);
    expect(step()?.values.path).toEqual([
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 0.5, y: 0.5 },
          { x: 1, y: 1 },
        ],
      },
    ]);
    await call('edit_path', args(id, { action: 'cut', point: 1 }));
    expect(step()?.values.path).toHaveLength(2);
    const joined = await call(
      'edit_path',
      args(id, {
        action: 'join',
        subpath: 0,
        point: 1,
        with: { stepId: id, subpath: 1, point: 0 },
      }),
    );
    expect(joined.data.did).toBe('Join path ends');
    expect(step()?.values.path).toHaveLength(1);
    const closed = await call('edit_path', args(id, { action: 'close' }));
    expect(closed.data.did).toBe('Close path');
  });

  test('joins another path layer in, its layer going', async () => {
    const window = createMemoryWindow();
    const { call, id } = await path(window);
    const other = await call('add_layer', {
      photoId: null,
      toolId: 'layer:path',
      values: {
        path: LINE,
        placement: { x: 0.5, y: 0.5, width: 0.3, height: 0.3, rotation: 0 },
      },
      layerId: null,
    });
    const joined = await call(
      'edit_path',
      args(id, {
        action: 'join',
        point: 1,
        with: { stepId: other.data.stepId, subpath: 0, point: 0 },
      }),
    );
    expect(joined.data.did).toBe('Join paths');
    expect(steps(window).map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:path',
    ]);
  });

  test('smooths a point, and makes it a corner again', async () => {
    const window = createMemoryWindow();
    const { call, id } = await path(window);
    await call('edit_path', args(id, { action: 'add_point', point: 0 }));
    const smooth = await call(
      'edit_path',
      args(id, { action: 'smooth', point: 1 }),
    );
    expect(smooth.data).toMatchObject({ changed: true, did: 'Smooth point' });
    const point = () =>
      (
        steps(window).find((each) => each.id === id)?.values.path as {
          points: Record<string, unknown>[];
        }[]
      )[0].points[1];
    expect(point()).toHaveProperty('in');
    const corner = await call(
      'edit_path',
      args(id, { action: 'corner', point: 1 }),
    );
    expect(corner.data).toMatchObject({ did: 'Corner point' });
    expect(point()).not.toHaveProperty('in');
  });

  test('says when it is not a path, or there is nothing to do', async () => {
    const window = createMemoryWindow();
    const { call, id } = await path(window);
    const nothing = await call(
      'edit_path',
      args(id, { action: 'cut', point: 0 }),
    );
    expect(nothing.data.changed).toBe(false);
    await expect(
      call('edit_path', args('nope', { action: 'reverse' })),
    ).rejects.toThrow(/not a path layer/);
  });
});

describe('open_image with an SVG', () => {
  const SVG = `<svg width="400" height="200">
    <g id="Logo"><rect width="100" height="50" fill="red"/><circle cx="200" cy="100" r="40" fill="blue"/></g>
    <image width="10" height="10" href="data:image/png;base64,AAAA"/>
    <g mask="url(#m)"><path d="M0 0 L10 0 L5 5 Z"/></g>
  </svg>`;

  test('opens a drawing as a new photo, at once', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'propose');
    const opened = await call('open_image', {
      name: 'logo.svg',
      mimeType: 'image/svg+xml',
      data: SVG,
      photoId: null,
    });
    expect(opened.data.photoId).toBe('logo.svg');
    expect(opened.data.layerIds).toHaveLength(2);
    expect(opened.data.skipped).toContain('masks');
    expect(window.canvases.get('logo.svg')).toMatchObject({
      width: 400,
      height: 200,
    });
    expect(window.committed.get('logo.svg')?.steps.length).toBeGreaterThan(3);
  });

  test('puts a drawing on a photo as proposed layers', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'propose');
    const placed = await call('open_image', {
      name: 'drawing.svg',
      mimeType: 'image/svg+xml',
      // As base64, as other pictures come.
      data: btoa(SVG),
      photoId: 'beach.jpg',
    });
    expect(placed.data).toMatchObject({
      changed: true,
      proposed: true,
      did: 'Import drawing',
    });
    expect(steps(window).map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:shape',
      'layer:shape',
      BOARD_TOOL,
      'layer:bitmap',
      BOARD_TOOL,
      'layer:path',
    ]);
    const bitmap = steps(window).find((step) => step.toolId === 'layer:bitmap');
    expect(bitmap?.values.asset).toBe('svg-asset-1');
  });

  test('refuses what is not SVG', async () => {
    const { call } = await connectAgent(createMemoryWindow());
    await expect(
      call('open_image', {
        name: 'page.svg',
        mimeType: 'image/svg+xml',
        data: '<html/>',
        photoId: null,
      }),
    ).rejects.toThrow(/Not an SVG file/);
  });
});
