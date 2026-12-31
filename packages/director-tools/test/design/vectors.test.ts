import { BOARD_TOOL } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const steps = (window: MemoryWindow, photoId = 'beach.jpg') =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps ?? [];

/** A step of the open photo, by id. */
const stepOf = (window: MemoryWindow, id: unknown) =>
  steps(window).find((step) => step.id === id);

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

  test('says the text changed while its font loaded, and changes nothing', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Sale', font: 'g:Inter' },
      layerId: null,
    });
    const ports = window.ports;
    // The person makes it "Sold" while the font's files load.
    window.ports = (context, photoId) => {
      const given = ports(context, photoId);
      return {
        ...given,
        outlineText: async (props, frame) => {
          const now = window.committed.get(photoId);
          if (now) {
            window.committed.set(photoId, {
              ...now,
              steps: now.steps.map((step) =>
                step.id === added.data.stepId
                  ? { ...step, values: { ...step.values, text: 'Sold' } }
                  : step,
              ),
            });
          }
          return given.outlineText(props, frame);
        },
      };
    };
    await expect(
      call('layer', {
        photoId: null,
        id: added.data.stepId,
        action: 'to_path',
        name: null,
        with: null,
      }),
    ).rejects.toThrow(/changed while it was being worked out/);
    expect(stepOf(window, added.data.stepId)?.values.text).toBe('Sold');
    expect(steps(window).some((step) => step.toolId === 'layer:path')).toBe(
      false,
    );
  });

  test('says why text repeated across the photo can’t become shapes', async () => {
    const { call } = await connectAgent(createMemoryWindow(), 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Sale', font: 'g:Inter', repeat: true },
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
    ).rejects.toThrow(/repeats across the photo/);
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
    points: null,
    axis: null,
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
      )?.[0]?.points[1];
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

describe('path operations', () => {
  async function square(
    call: Awaited<ReturnType<typeof connectAgent>>['call'],
    values: Record<string, unknown> = {},
  ) {
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        shape: 'rect',
        fill: '#ff0000',
        placement: { x: 0.1, y: 0.1, width: 0.3, height: 0.4, rotation: 0 },
        ...values,
      },
      layerId: null,
    });
    return added.data.stepId as string;
  }

  const ops = (stepId: string, more: Record<string, unknown>) => ({
    photoId: null,
    stepId,
    distance: null,
    join: null,
    tolerance: null,
    columns: null,
    rows: null,
    highlight: null,
    at: null,
    color: null,
    width: null,
    guides: null,
    ...more,
  });

  test('live effects and a warp are values; expand bakes them, a path a copy', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const id = await square(call, {
      effects: [
        { type: 'round', radius: 2 },
        { type: 'transform', moveX: 10, copies: 1 },
      ],
      warp: 'flag',
      warpBend: 40,
    });
    expect(
      steps(window).find((step) => step.id === id)?.values.effects,
    ).toHaveLength(2);
    const made = await call('path_ops', ops(id, { action: 'expand' }));
    expect(made.data).toMatchObject({
      changed: true,
      did: 'Expand appearance',
    });
    expect(made.data.stepIds).toHaveLength(2);
    for (const stepId of made.data.stepIds as string[]) {
      const step = steps(window).find((each) => each.id === stepId);
      expect(step?.toolId).toBe('layer:path');
      expect(step?.values).toMatchObject({ effects: [], warp: 'none' });
    }
    const again = await call(
      'path_ops',
      ops(made.data.stepIds[0], { action: 'expand' }),
    );
    expect(again.data).toMatchObject({ changed: false });
  });

  test('outline_stroke makes the outline a filled path above the shape', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const id = await square(call, { stroke: '#0000ff', strokeWidth: 2 });
    const made = await call('path_ops', ops(id, { action: 'outline_stroke' }));
    expect(made.data).toMatchObject({ changed: true, did: 'Outline stroke' });
    const path = steps(window).find((step) => step.id === made.data.stepId);
    expect(path?.toolId).toBe('layer:path');
    expect(path?.values.fill).toBe('#0000ff');
    expect(
      steps(window).find((step) => step.id === id)?.values.strokeWidth,
    ).toBe(0);
  });

  test('offsets, simplifies and smooths, each one change', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const id = await square(call);
    const grown = await call(
      'path_ops',
      ops(id, { action: 'offset', distance: 2, join: 'miter' }),
    );
    expect(grown.data).toMatchObject({ changed: true, did: 'Offset path' });
    const simple = await call('path_ops', ops(id, { action: 'simplify' }));
    expect(simple.data.changed).toBe(true);
    // The shape is a path now, under a new id.
    const smooth = await call(
      'path_ops',
      ops(simple.data.stepId, { action: 'smooth' }),
    );
    expect(smooth.data).toMatchObject({ changed: true, did: 'Smooth path' });
    await expect(
      call('path_ops', ops(id, { action: 'offset' })),
    ).rejects.toThrow(/needs the distance/);
  });

  test('says when there is no outline to make a shape of', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const id = await square(call);
    await expect(
      call('path_ops', ops(id, { action: 'outline_stroke' })),
    ).rejects.toThrow(/not a shape or path this works on/);
  });

  test('mesh puts a gradient mesh of its fill over a shape, clipped by it', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const id = await square(call);
    const made = await call(
      'path_ops',
      ops(id, {
        action: 'mesh',
        columns: 3,
        rows: 3,
        highlight: { to: 'center', amount: 100 },
      }),
    );
    const mesh = stepOf(window, made.data.stepId);
    expect(mesh?.toolId).toBe('layer:gradient-mesh');
    expect(
      (mesh?.values.mesh as { colors: string[] } | undefined)?.colors[4],
    ).toBe('#ffffff');
    expect(stepOf(window, id)?.enabled).toBe(false);
  });

  test('mesh takes as many lines as asked (it stopped at 16)', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const id = await square(call);
    const made = await call(
      'path_ops',
      ops(id, { action: 'mesh', columns: 40, rows: 17 }),
    );
    const mesh = stepOf(window, made.data.stepId)?.values.mesh as
      | { columns: number; rows: number }
      | undefined;
    expect(mesh).toMatchObject({ columns: 40, rows: 17 });
    await expect(
      call('path_ops', ops(id, { action: 'mesh', columns: 1, rows: 4 })),
    ).rejects.toThrow(/at least 2/);
  });

  test('split_grid takes more than 50 columns (it stopped there)', async () => {
    // 100 × 100 is doc's test; here only that the call takes past the old cap.
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const id = await square(call);
    const made = await call(
      'path_ops',
      ops(id, { action: 'split_grid', columns: 51, rows: 2 }),
    );
    expect(made.data.stepIds).toHaveLength(102);
  });

  test('combine_shapes divides into pieces, their ids returned', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const red = await square(call);
    const blue = await square(call, {
      fill: '#0000ff',
      placement: { x: 0.2, y: 0.1, width: 0.3, height: 0.4, rotation: 0 },
    });
    const made = await call('combine_shapes', {
      photoId: null,
      ids: [red, blue],
      op: 'divide',
    });
    expect(made.data).toMatchObject({ changed: true, did: 'Divide shapes' });
    expect(made.data.stepIds).toHaveLength(3);
  });

  test('shape_builder with a knife cuts a shape along the line, one alone is enough', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const red = await square(call);
    const cut = (knife: number[]) =>
      call('shape_builder', {
        photoId: null,
        ids: [red],
        merge: null,
        erase: null,
        knife,
        intertwine: null,
      });
    // Down through the middle of the square: two pieces where it was.
    const made = await cut([0.25, 0, 0.25, 1]);
    expect(made.data).toMatchObject({ changed: true, did: 'Knife' });
    expect(made.data.stepIds).toHaveLength(2);
    expect(stepOf(window, red)).toBeUndefined();
    // A line beside them cuts nothing.
    await expect(cut([0.9, 0, 0.9, 1])).rejects.toThrow(/cuts none/);
  });

  test('shape_builder with an intertwine line shows that part of a layer in front, following it', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const red = await square(call);
    const blue = await square(call, {
      fill: '#0000ff',
      placement: { x: 0.2, y: 0.1, width: 0.3, height: 0.4, rotation: 0 },
    });
    const intertwine = (ids: string[], around: number[]) =>
      call('shape_builder', {
        photoId: null,
        ids,
        merge: null,
        erase: null,
        knife: null,
        intertwine: around,
      });
    const made = await intertwine([red, blue], [0.2, 0.1, 0.4, 0.1, 0.4, 0.3]);
    expect(made.data).toMatchObject({ changed: true, did: 'Part in front' });
    expect(stepOf(window, made.data.stepId)).toMatchObject({
      toolId: 'layer:instance',
      values: { of: red, mask: 'path' },
    });
    await expect(
      intertwine(['gone'], [0.2, 0.1, 0.4, 0.1, 0.4, 0.3]),
    ).resolves.toMatchObject({ data: { changed: false } });
  });
});

describe('Make with Top Object', () => {
  test('bends the shapes under the top one into it, together, and releases', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const add = async (values: Record<string, unknown>) =>
      (
        await call('add_layer', {
          photoId: null,
          toolId: 'layer:shape',
          values: { shape: 'rect', fill: '#ff0000', ...values },
          layerId: null,
        })
      ).data.stepId as string;
    const left = await add({
      placement: { x: 0.1, y: 0.2, width: 0.3, height: 0.3, rotation: 0 },
    });
    const right = await add({
      placement: { x: 0.5, y: 0.2, width: 0.3, height: 0.3, rotation: 0 },
    });
    const top = await add({
      shape: 'ellipse',
      placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    });
    const made = await call('combine_shapes', {
      photoId: null,
      ids: [left, right, top],
      op: 'envelope',
    });
    expect(made.data).toMatchObject({
      changed: true,
      did: 'Make with top object',
      stepIds: [left, right],
    });
    const steps = window.committed.get('beach.jpg')?.steps ?? [];
    expect(steps.some((step) => step.id === top)).toBe(false);
    expect(steps.find((step) => step.id === left)?.values.warp).toBe('object');
    const none = await call('combine_shapes', {
      photoId: null,
      ids: [left],
      op: 'envelope',
    });
    expect(none.data.changed).toBe(false);
  });
});

describe('Live Paint', () => {
  test('makes shapes a Live Paint, paints a face and an edge, expands and releases it', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const add = async (values: Record<string, unknown>) =>
      (
        await call('add_layer', {
          photoId: null,
          toolId: 'layer:shape',
          values: { shape: 'rect', ...values },
          layerId: null,
        })
      ).data.stepId as string;
    const red = await add({
      fill: '#ff0000',
      placement: { x: 0.1, y: 0.1, width: 0.4, height: 0.4, rotation: 0 },
    });
    const blue = await add({
      fill: '#0000ff',
      placement: { x: 0.3, y: 0.3, width: 0.4, height: 0.4, rotation: 0 },
    });
    const made = await call('combine_shapes', {
      photoId: null,
      ids: [red, blue],
      op: 'live_paint',
    });
    const id = made.data.stepId as string;
    expect(stepOf(window, id)?.toolId).toBe('layer:live-paint');
    expect(stepOf(window, red)).toBeUndefined();
    const fills = () =>
      ((stepOf(window, id)?.values.fills ?? []) as { color: string }[]).map(
        (fill) => fill.color,
      );
    expect(fills().sort()).toEqual(['#0000ff', '#0000ff', '#ff0000']);
    const bucket = (more: Record<string, unknown>) =>
      call('path_ops', {
        guides: null,
        photoId: null,
        stepId: id,
        distance: null,
        join: null,
        tolerance: null,
        columns: null,
        rows: null,
        highlight: null,
        at: null,
        color: null,
        width: null,
        ...more,
      });
    await bucket({
      action: 'paint_face',
      at: { x: 0.2, y: 0.2 },
      color: '#00ff00',
    });
    expect(fills().sort()).toEqual(['#0000ff', '#0000ff', '#00ff00']);
    const dots = { fillStyle: 'pattern', fillPattern: 'grid' };
    await bucket({
      action: 'paint_face',
      at: { x: 0.2, y: 0.2 },
      color: '#00ff00',
      fill: dots,
    });
    expect(stepOf(window, id)?.values.fills).toContainEqual(
      expect.objectContaining({ color: '#00ff00', fill: dots }),
    );
    // A value a fill hasn't is said, not left out.
    await expect(
      bucket({
        action: 'paint_face',
        at: { x: 0.2, y: 0.2 },
        color: '#00ff00',
        fill: { fillStyle: 'sparkle' },
      }),
    ).rejects.toThrow(/fillStyle/);
    await bucket({ action: 'paint_edge', at: { x: 0.3, y: 0.1 }, width: 1 });
    expect(stepOf(window, id)?.values.edges).toHaveLength(1);
    await expect(
      bucket({ action: 'paint_face', at: null, color: '#00ff00' }),
    ).rejects.toThrow(/needs the point/);
    const expanded = await bucket({ action: 'expand' });
    // Three faces, and the one edge stroked.
    expect(expanded.data.stepIds).toHaveLength(4);

    // Lines that stay as they are drawn, the paint under them.
    const line = await add({ shape: 'ellipse', fill: 'transparent' });
    const under = await call('combine_shapes', {
      photoId: null,
      ids: [line],
      op: 'live_paint',
      keepLines: true,
      gap: 1,
    });
    expect(stepOf(window, line)).toBeDefined();
    expect(stepOf(window, under.data.stepId as string)?.values.gap).toBe(1);
  });

  test('releases a Live Paint’s paths', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const live = await call('add_layer', {
      photoId: null,
      toolId: 'layer:live-paint',
      values: {},
      layerId: null,
    });
    const released = await call('path_ops', {
      guides: null,
      photoId: null,
      stepId: live.data.stepId,
      action: 'release',
      distance: null,
      join: null,
      tolerance: null,
      columns: null,
      rows: null,
      highlight: null,
      at: null,
      color: null,
      width: null,
    });
    expect(released.data.stepIds).toHaveLength(2);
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
    // Masks come in (one it can't find is left off, as browsers do).
    expect(opened.data.skipped).not.toContain('masks');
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

test('a perspective warp is added with its planes and straightened by reshape', async () => {
  const window = createMemoryWindow();
  const { call } = await connectAgent(window, 'auto');
  const quad = (...points: number[]) => ({
    points,
    size: 1,
    erase: false,
    color: null,
    soft: null,
  });
  const added = await call('add_layer', {
    photoId: null,
    toolId: 'layer:perspective-warp',
    values: {
      planes: [quad(0.1, 0.2, 0.5, 0.2, 0.5, 0.8, 0.1, 0.8)],
      warped: [quad(0.1, 0.2, 0.52, 0.25, 0.48, 0.75, 0.1, 0.8)],
    },
    layerId: null,
  });
  const reshape = {
    photoId: null,
    flip: null,
    skew: null,
    corners: null,
    warp: null,
    plane: null,
  };
  await call('reshape', {
    ...reshape,
    ids: [added.data.stepId],
    straighten: 'vertical',
  });
  const [warped] = (stepOf(window, added.data.stepId)?.values.warped ?? []) as {
    points: number[];
  }[];
  expect(warped.points[2]).toBeCloseTo(0.5);
  expect(warped.points[4]).toBeCloseTo(0.5);
  expect(warped.points[3]).toBeCloseTo(0.25);
  const shape = await call('add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: null,
    layerId: null,
  });
  await expect(
    call('reshape', {
      ...reshape,
      ids: [shape.data.stepId],
      straighten: 'both',
    }),
  ).rejects.toThrow('perspective warp layer');
});
