import {
  type AreaShape,
  combinePaths,
  type Outline,
  type Paper,
  type PathOp,
  type TextOutline,
} from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  ADJUST_TOOL,
  areaRetouchFlow,
  autoAlignFlow,
  autoBlendFlow,
  autoSettingsFlow,
  type BakePlan,
  BITMAP_TOOL,
  blobBrushFlow,
  bodyFlow,
  cameraRawFlow,
  clearArea,
  combineFlow,
  copyFlow,
  cropToSelectionFlow,
  defineBrushFlow,
  eraseFlow,
  type Flow,
  faceFlow,
  featherArea,
  fillFlow,
  historyBrushFlow,
  isFlowProblem,
  magneticLassoFlow,
  magneticPenFlow,
  maskFlow,
  matchExposureFlow,
  type PhotoDocument,
  type Prepared,
  pathfinderFlow,
  patternFlow,
  pencilFlow,
  photoLight,
  selectArea,
  setAutoValues,
  shapeBuilderFlow,
  simplifyFlow,
  strokeSelectionFlow,
  toPathFlow,
  traceFlow,
} from '../src';
import { after, bodyAt, EMPTY, faceAt, layered } from './fixtures';

/*
 * A flow reads the document, waits on the window (paper.js, a font's
 * files, the tracer: seconds the first time), then makes its edit of the
 * document as it is by then. When what it read changed meanwhile, the
 * edit it worked out is stale: it makes nothing, and says so (`still`).
 */

const FRAME = { width: 1000, height: 500 };

const LETTERS: TextOutline = {
  cx: 500,
  cy: 250,
  angle: 0,
  px: 40,
  background: null,
  path: [
    {
      closed: true,
      points: [
        { x: 480, y: 230 },
        { x: 520, y: 230 },
        { x: 520, y: 270 },
      ],
    },
  ],
};

const ports = {
  frame: FRAME,
  paper: async () => paper as unknown as Paper,
  combine: async (op: PathOp, outlines: Outline[]) =>
    combinePaths(paper as unknown as Paper, op, outlines),
  outlineText: async () => LETTERS,
  trace: async () => ({
    preset: 'logo' as const,
    width: 1000,
    height: 500,
    shapes: [
      {
        color: '#ff0000',
        path: [
          {
            closed: true,
            points: [
              { x: 10, y: 10 },
              { x: 500, y: 10 },
              { x: 500, y: 400 },
              { x: 10, y: 400 },
            ],
          },
        ],
      },
    ],
  }),
  bake: async (plan: BakePlan) => ({
    assetId: 'baked',
    placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    plan,
  }),
  maskAsset: async () => ({ assetId: 'mask' }),
  areaOutline: async () => [
    {
      closed: true,
      points: [
        { x: 0.25, y: 0.25 },
        { x: 0.75, y: 0.25 },
        { x: 0.75, y: 0.75 },
        { x: 0.25, y: 0.75 },
      ],
    },
  ],
  areaBounds: async () => ({ x: 0.1, y: 0.1, width: 0.4, height: 0.5 }),
  faces: async () => [faceAt(0.5, 0.5)],
  people: async () => [],
  bodies: async () => [bodyAt(0.5, 0.1, 0.8)],
  pixels: async () => disc(),
  measure: async () => disc(),
  keep: async () => 'kept',
  keepTip: async () => 'tip',
  cameraData: async () => 'linear',
};

/** A dark disc on white, 32 px: a picture with edges, a tip, light to measure. */
function disc() {
  const S = 32;
  const data = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const inside = Math.hypot(x - 15.5, y - 15.5) < 9;
      data.set(
        inside ? [30, 40, 50, 255] : [240, 235, 230, 255],
        (y * S + x) * 4,
      );
    }
  }
  return { width: S, height: S, data };
}

const square = (photo: PhotoDocument, x: number) =>
  layered(photo, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    },
  });

async function preparedOf<R>(flow: Promise<Flow<R>>): Promise<Prepared<R>> {
  const got = await flow;
  if (isFlowProblem(got)) throw new Error(got.problem);
  return got;
}

/** `photo` with step `id`'s values changed, as the person did meanwhile. */
const withValues = (
  photo: PhotoDocument,
  id: string,
  values: Record<string, unknown>,
): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((step) =>
    step.id === id ? { ...step, values: { ...step.values, ...values } } : step,
  ),
});

/** `photo` with step `id` changed otherwise (hidden, locked). */
const withStep = (
  photo: PhotoDocument,
  id: string,
  change: Record<string, unknown>,
): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((step) =>
    step.id === id ? { ...step, ...change } : step,
  ),
});

const withoutStep = (photo: PhotoDocument, id: string): PhotoDocument => ({
  ...photo,
  steps: photo.steps.filter((step) => step.id !== id),
});

/** `photo` cropped first: the picture the layers draw on is another. */
const cropped = (photo: PhotoDocument): PhotoDocument => {
  const crop = layered(photo, 'layer:crop', {
    values: { rect: { x: 0, y: 0, width: 0.5, height: 1 } },
  });
  return crop.photo;
};

describe('a flow’s edit of a document that changed meanwhile', () => {
  it('combine: the shapes as they were make the edit; moved, hidden, locked or gone, nothing', async () => {
    const one = square(EMPTY, 0.1);
    const two = square(one.photo, 0.2);
    const photo = two.photo;
    const flow = await preparedOf(
      combineFlow(photo, [one.id, two.id], 'unite', ports),
    );
    expect(flow.make(photo, [])).not.toBeNull();
    expect(flow.still?.(photo)).toBe(true);
    const moved = withValues(photo, two.id, {
      placement: { x: 0.6, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    });
    for (const now of [
      moved,
      withStep(photo, one.id, { enabled: false }),
      withStep(photo, two.id, { locked: true }),
      withoutStep(photo, two.id),
      cropped(photo),
    ]) {
      expect(flow.make(now, [])).toBeNull();
      expect(flow.still?.(now)).toBe(false);
    }
    // A layer it did not read changes: the edit is still good.
    const other = square(photo, 0.7);
    expect(flow.make(other.photo, [])).not.toBeNull();
  });

  it('text to a path: the letters of the text as it was, not of the text it is now', async () => {
    const text = layered(EMPTY, 'layer:text', {
      values: { text: 'Sale', font: 'g:Inter', position: 'free' },
    });
    const flow = await preparedOf(toPathFlow(text.photo, text.id, ports));
    expect(flow.make(text.photo, [])?.result).toBeTruthy();
    const sold = withValues(text.photo, text.id, { text: 'Sold' });
    expect(flow.make(sold, [])).toBeNull();
    expect(flow.still?.(sold)).toBe(false);
  });

  it('simplify: the points of the path as it was', async () => {
    const pen = layered(EMPTY, 'layer:path', {
      values: {
        path: [
          {
            closed: true,
            points: Array.from({ length: 48 }, (_, i) => ({
              x: 0.5 + 0.5 * Math.cos((i * Math.PI) / 24),
              y: 0.5 + 0.5 * Math.sin((i * Math.PI) / 24),
            })),
          },
        ],
      },
    });
    const flow = await preparedOf(
      simplifyFlow(pen.photo, pen.id, { tolerance: 0.2 }, ports),
    );
    expect(flow.make(pen.photo, [])?.result).toBe(pen.id);
    const redrawn = withValues(pen.photo, pen.id, {
      path: [
        {
          closed: true,
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
          ],
        },
      ],
    });
    expect(flow.make(redrawn, [])).toBeNull();
  });

  it('Pathfinder: the pieces of the shapes as they were', async () => {
    const one = square(EMPTY, 0.1);
    const two = square(one.photo, 0.2);
    const flow = await preparedOf(
      pathfinderFlow(two.photo, [one.id, two.id], 'divide', ports),
    );
    expect(flow.make(two.photo, [])).not.toBeNull();
    expect(
      flow.make(withValues(two.photo, one.id, { fill: '#0000ff' }), []),
    ).toBeNull();
  });

  it('Shape Builder: the shapes it changes as they were, not the others', async () => {
    const one = square(EMPTY, 0.1);
    const two = square(one.photo, 0.2);
    const far = square(two.photo, 0.7);
    const flow = await preparedOf(
      shapeBuilderFlow(
        far.photo,
        [one.id, two.id, far.id],
        { erase: [{ x: 0.25, y: 0.4 }] },
        ports,
      ),
    );
    const placement = { x: 0.6, y: 0.2, width: 0.2, height: 0.4, rotation: 0 };
    expect(
      flow.make(withValues(far.photo, far.id, { placement }), []),
    ).not.toBeNull();
    expect(
      flow.make(withValues(far.photo, one.id, { placement }), []),
    ).toBeNull();
  });

  it('Image Trace of one layer: that layer as it was; of what shows, any change but the frame’s is fine', async () => {
    const one = square(EMPTY, 0.1);
    const alone = await preparedOf(
      traceFlow(one.photo, { preset: 'logo', from: one.id }, ports),
    );
    expect(alone.make(one.photo, [])).not.toBeNull();
    expect(
      alone.make(withValues(one.photo, one.id, { fill: '#00ff00' }), []),
    ).toBeNull();
    const shown = await preparedOf(
      traceFlow(one.photo, { preset: 'logo' }, ports),
    );
    expect(
      shown.make(withValues(one.photo, one.id, { fill: '#00ff00' }), []),
    ).not.toBeNull();
    expect(shown.make(cropped(one.photo), [])).toBeNull();
  });
});

/* ---------- the flows that wait on the render worker or a model ---------- */

/**
 * A flow's edit is made of the document as it was, and of ones changed
 * only where it did not read (`fine`); of ones changed where it read
 * (`stale`), nothing, and `still` says so.
 */
function expectReads<R>(
  flow: Prepared<R>,
  photo: PhotoDocument,
  {
    stale,
    fine = {},
  }: {
    stale: Record<string, PhotoDocument>;
    fine?: Record<string, PhotoDocument>;
  },
) {
  expect(flow.make(photo, []), 'as it was').not.toBeNull();
  expect(flow.still?.(photo) ?? true, 'as it was').toBe(true);
  for (const [name, now] of Object.entries(stale)) {
    expect(flow.still?.(now), name).toBe(false);
    expect(flow.make(now, []), name).toBeNull();
  }
  for (const [name, now] of Object.entries(fine)) {
    expect(flow.still?.(now) ?? true, name).toBe(true);
    expect(flow.make(now, []), name).not.toBeNull();
  }
}

const RECT: AreaShape = {
  kind: 'rect',
  rect: { x: 0.1, y: 0.1, width: 0.4, height: 0.5 },
};
const OTHER: AreaShape = {
  kind: 'rect',
  rect: { x: 0.4, y: 0.2, width: 0.3, height: 0.3 },
};

const selected = (
  photo: PhotoDocument,
  shape: AreaShape,
  change: 'replace' | 'add' = 'replace',
) => after(photo, selectArea(photo, shape, change));

/** Two rectangles selected: an outline the window combines (paper.js). */
const outlined = (photo: PhotoDocument) =>
  selected(selected(photo, RECT), OTHER, 'add');

/** The selection's changes the person may make meanwhile, and a crop. */
const selectionChanged = (photo: PhotoDocument) => ({
  reselected: selected(photo, {
    kind: 'rect',
    rect: { x: 0, y: 0, width: 0.3, height: 0.3 },
  }),
  deselected: after(photo, clearArea(photo)),
  feathered: after(photo, featherArea(photo, 5)),
  cropped: cropped(photo),
});

/** A layer on top the flow never read. */
const unrelated = (photo: PhotoDocument) => square(photo, 0.7).photo;

const PLACED = { x: 0, y: 0, width: 1, height: 1, rotation: 0 };

/** A Pixels layer over a shape, the rectangle selected. */
function pixelsLayer() {
  const under = square(EMPTY, 0.1);
  const pixels = layered(under.photo, BITMAP_TOOL, {
    values: { asset: 'pixels', placement: PLACED },
  });
  return { photo: selected(pixels.photo, RECT), id: pixels.id };
}

/** `photo` with step `id` moved. */
const moved = (photo: PhotoDocument, id: string) =>
  withValues(photo, id, {
    placement: { x: 0.3, y: 0.1, width: 0.5, height: 0.5, rotation: 0 },
  });

/** `photo` with step `id` moved, hidden, locked and deleted. */
const touched = (photo: PhotoDocument, id: string) => ({
  moved: moved(photo, id),
  hidden: withStep(photo, id, { enabled: false }),
  locked: withStep(photo, id, { locked: true }),
  deleted: withoutStep(photo, id),
});

describe('a pixel or selection flow’s edit of a document that changed meanwhile', () => {
  it('mask: the selection as it was, not the one made since', async () => {
    const one = square(EMPTY, 0.1);
    const photo = outlined(one.photo);
    const flow = await preparedOf(maskFlow(photo, [one.id], ports));
    expectReads(flow, photo, {
      stale: selectionChanged(photo),
      // The layer masked is not read: moved, it takes the mask as well.
      fine: { unrelated: unrelated(photo), target: moved(photo, one.id) },
    });
  });

  it('mask drawn by the worker: the layer its selection looked at, not what shows', async () => {
    const one = square(EMPTY, 0.1);
    const photo = selected(one.photo, { kind: 'subject', from: one.id });
    const flow = await preparedOf(maskFlow(photo, [one.id], ports));
    expect(flow.assets).toEqual(['mask']);
    expectReads(flow, photo, {
      stale: { ...selectionChanged(photo), looked: moved(photo, one.id) },
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('fill: the selection as it was', async () => {
    const photo = outlined(square(EMPTY, 0.1).photo);
    const flow = await preparedOf(fillFlow(photo, '#00ff00', ports));
    expectReads(flow, photo, {
      stale: selectionChanged(photo),
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('Edit › Stroke: the selection its band is of', async () => {
    const photo = selected(square(EMPTY, 0.1).photo, RECT);
    const flow = await preparedOf(
      strokeSelectionFlow(photo, { width: 10, color: '#000000' }, ports),
    );
    expectReads(flow, photo, {
      stale: selectionChanged(photo),
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('content-aware fill of the selection: the selection as it was', async () => {
    const photo = outlined(square(EMPTY, 0.1).photo);
    const flow = await preparedOf(
      areaRetouchFlow(photo, { kind: 'fill', fill: 'texture' }, ports),
    );
    expectReads(flow, photo, {
      stale: selectionChanged(photo),
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('delete in the selection: the Pixels layer and the selection as they were', async () => {
    const { photo, id } = pixelsLayer();
    const flow = await preparedOf(eraseFlow(photo, id, ports));
    expectReads(flow, photo, {
      stale: { ...touched(photo, id), ...selectionChanged(photo) },
      // What shows over it is not what it deletes from.
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('filled or deleted by a color picked on all that shows: the layers it was picked on, up to the top one', async () => {
    // Looked at up to the top layer, there was no saying what that was.
    const { photo: under, id } = pixelsLayer();
    const top = square(under, 0.5);
    const photo = selected(top.photo, {
      kind: 'color',
      x: 0.6,
      y: 0.4,
      tolerance: 20,
      contiguous: true,
    });
    const recolored = withValues(photo, top.id, { fill: '#0000ff' });
    const fill = await preparedOf(fillFlow(photo, '#00ff00', ports));
    expectReads(fill, photo, {
      stale: { recolored },
      fine: { unrelated: unrelated(photo) },
    });
    const erase = await preparedOf(eraseFlow(photo, id, ports));
    expectReads(erase, photo, {
      stale: { recolored },
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('copy one layer in the selection: that layer and the selection as they were', async () => {
    const { photo, id } = pixelsLayer();
    const flow = await preparedOf(copyFlow(photo, id, ports));
    // Drawn alone, it is copied hidden or locked all the same.
    const { moved: shifted, deleted } = touched(photo, id);
    expectReads(flow, photo, {
      stale: { shifted, deleted, ...selectionChanged(photo) },
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('define pattern of one layer: that layer as it was', async () => {
    const { photo, id } = pixelsLayer();
    const flow = await preparedOf(patternFlow(photo, { from: id }, ports));
    expectReads(flow, photo, {
      stale: {
        moved: moved(photo, id),
        reselected: selectionChanged(photo).reselected,
      },
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('define a brush: the layer alone as it was; of what shows, the selection', async () => {
    const { photo, id } = pixelsLayer();
    const alone = await preparedOf(
      defineBrushFlow(photo, { from: id, name: 'Dot' }, ports),
    );
    expectReads(alone, photo, {
      stale: { moved: moved(photo, id), cropped: cropped(photo) },
      fine: {
        unrelated: unrelated(photo),
        reselected: selectionChanged(photo).reselected,
      },
    });
    const shown = await preparedOf(
      defineBrushFlow(photo, { name: 'Dot' }, ports),
    );
    expectReads(shown, photo, {
      stale: selectionChanged(photo),
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('crop to the selection: the selection whose box was measured', async () => {
    const photo = selected(square(EMPTY, 0.1).photo, RECT);
    const flow = await preparedOf(cropToSelectionFlow(photo, ports));
    expectReads(flow, photo, {
      stale: selectionChanged(photo),
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('faces and bodies: found on the picture the layers draw on, as it was', async () => {
    const photo = square(EMPTY, 0.1).photo;
    const face = await preparedOf(
      faceFlow(photo, { face: 1, set: { eyeSize: 20 } }, ports),
    );
    expectReads(face, photo, {
      stale: { cropped: cropped(photo) },
      fine: { unrelated: unrelated(photo) },
    });
    const body = await preparedOf(
      bodyFlow(photo, { body: 1, set: { waist: -20 } }, ports),
    );
    expectReads(body, photo, {
      stale: { cropped: cropped(photo) },
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('Camera RAW: nothing, so a photo cropped while its RAW was read (seconds) is developed all the same', async () => {
    const photo = square(EMPTY, 0.1).photo;
    const flow = await preparedOf(cameraRawFlow(photo, ports, { exposure: 1 }));
    const now = cropped(photo);
    expect(flow.still).toBeUndefined();
    const made = after(now, flow.make(now, []));
    expect(made.steps.slice(0, 2).map(({ toolId }) => toolId)).toEqual([
      'layer:raw',
      'layer:crop',
    ]);
    // The window's own: never let go for a flow that made nothing.
    expect(flow.assets).toEqual([]);
  });

  it('History Brush: the state drawn on the canvas as it was', async () => {
    const photo = square(EMPTY, 0.1).photo;
    const flow = await preparedOf(
      historyBrushFlow(
        photo,
        {
          from: null,
          source: { width: 200, height: 100 },
          strokes: [
            { erase: false, size: 5, soft: 0, points: [0.2, 0.2, 0.4, 0.4] },
          ],
        },
        ports,
      ),
    );
    expectReads(flow, photo, {
      stale: { cropped: cropped(photo) },
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('Magnetic Lasso and Pen along one layer: that layer as it was', async () => {
    const { photo, id } = pixelsLayer();
    const points = [
      { x: 0.3, y: 0.3 },
      { x: 0.7, y: 0.3 },
      { x: 0.7, y: 0.7 },
      { x: 0.3, y: 0.7 },
    ];
    const lasso = await preparedOf(
      magneticLassoFlow(photo, { points, from: id }, ports),
    );
    expectReads(lasso, photo, {
      stale: { moved: moved(photo, id), cropped: cropped(photo) },
      fine: { unrelated: unrelated(photo) },
    });
    const pen = await preparedOf(
      magneticPenFlow(
        photo,
        { points, from: id, color: '#000000', stroke: 1 },
        ports,
      ),
    );
    expectReads(pen, photo, {
      stale: { moved: moved(photo, id), cropped: cropped(photo) },
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('Pencil and Blob Brush: drawn on the canvas as it was', async () => {
    const photo = square(EMPTY, 0.1).photo;
    const line = [
      { x: 0.6, y: 0.6 },
      { x: 0.7, y: 0.65 },
      { x: 0.8, y: 0.7 },
    ];
    const pencil = await preparedOf(
      pencilFlow(photo, { points: line, color: '#000000', width: 1 }, ports),
    );
    expectReads(pencil, photo, {
      stale: { cropped: cropped(photo) },
      fine: { unrelated: unrelated(photo) },
    });
    const blob = await preparedOf(
      blobBrushFlow(photo, { points: line, color: '#0000ff', size: 2 }, ports),
    );
    expectReads(blob, photo, {
      stale: { cropped: cropped(photo) },
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('Auto-Align and Auto-Blend: the layers as they were drawn', async () => {
    const first = layered(EMPTY, BITMAP_TOOL, {
      values: { asset: 'shot-1', placement: PLACED },
    });
    const second = layered(first.photo, BITMAP_TOOL, {
      values: { asset: 'shot-2', placement: PLACED },
    });
    const photo = second.photo;
    const ids = [first.id, second.id];
    const align = await preparedOf(autoAlignFlow(photo, ids, ports));
    // The same picture twice may line up already, with no edit to make;
    // what it read is as it was all the same.
    expect(align.still?.(photo)).toBe(true);
    expect(align.still?.(unrelated(photo))).toBe(true);
    for (const [name, now] of Object.entries({
      ...touched(photo, second.id),
      cropped: cropped(photo),
    })) {
      expect(align.still?.(now), name).toBe(false);
      expect(align.make(now, []), name).toBeNull();
    }
    const blend = await preparedOf(autoBlendFlow(photo, ids, ports));
    expectReads(blend, photo, {
      stale: {
        ...touched(photo, first.id),
        redrawn: withValues(photo, second.id, { asset: 'shot-3' }),
      },
      fine: { unrelated: unrelated(photo) },
    });
  });

  it('Auto and Match Total Exposure: the photo’s own settings as they were measured', async () => {
    const photo = square(EMPTY, 0.1).photo;
    const own = after(photo, setAutoValues(photo, { temperature: 30 }));
    const auto = await preparedOf(autoSettingsFlow(photo, ports));
    expectReads(auto, photo, {
      stale: { adjusted: own, cropped: cropped(photo) },
      fine: { unrelated: unrelated(photo) },
    });
    // A picture as bright as its exposure, matched to a brighter one.
    const lit = {
      measure: async (document: Pick<PhotoDocument, 'steps'>) => {
        const adjust = document.steps.find(
          (step) => step.toolId === ADJUST_TOOL,
        );
        const exposure = Number(adjust?.values.exposure ?? 0);
        const level = Math.min(250, 40 * 2 ** (exposure / 50));
        const data = new Uint8ClampedArray(16 * 4);
        for (let i = 0; i < 16; i++)
          data.set([level, level, level, 255], i * 4);
        return { width: 4, height: 4, data };
      },
    };
    const light = await photoLight(
      after(photo, setAutoValues(photo, { exposure: 40 })),
      lit,
    );
    if (light === null) throw new Error('nothing shows');
    const match = await preparedOf(matchExposureFlow(photo, light, lit));
    expectReads(match, photo, {
      stale: { adjusted: own, cropped: cropped(photo) },
      fine: { unrelated: unrelated(photo) },
    });
  });
});
