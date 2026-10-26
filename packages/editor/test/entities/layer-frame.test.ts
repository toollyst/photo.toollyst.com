import {
  createTrimMarks,
  fitArtboard,
  type PhotoDocument,
  pathStepOf,
  revealAll,
  type Step,
  setArtboards,
  settle,
} from '@photo/doc';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const { frameSettled, layerFrame } = await import(
  '../../src/entities/photo/lib/frame'
);
const store = () => usePhotoStore.getState();

/*
 * RT-184: a 24 MP photo is previewed on a 2048 px copy, and the worker
 * draws an edit a while after it is made. Edits that write pixels (Reveal
 * All, Fit Artboard, Trim Marks) read the canvas the layers draw on: it
 * must be the full-size one the document says at once, not the picture
 * last drawn (the photo before its crop) nor a preview's estimate of it.
 */

const SOURCE = {
  blob: new Blob(),
  url: '',
  thumbUrl: '',
  thumbBlob: new Blob(),
  width: 6000,
  height: 4000,
  type: 'image/jpeg',
  size: 0,
};

const step = (id: string, kind: string, values: Step['values']): Step => ({
  id,
  toolId: `layer:${kind}`,
  values,
  enabled: true,
});

/** A shape on top reaching 10% past the canvas's right and bottom. */
const SHAPE: Step = step('shape', 'shape', {
  shape: 'rect',
  fill: '#ff0000',
  placement: { x: 0.5, y: 0.5, width: 0.6, height: 0.6, rotation: 0 },
});

/** An edit's steps, without the ids it made. */
const stepsOf = (edit: { steps: Step[] } | null) =>
  edit?.steps.map(({ id: _, ...rest }) => rest);

/** A path layer's points and box. */
function drawnPath(photo: PhotoDocument, id: string) {
  const found = pathStepOf(photo, id);
  return found && { path: found.path, placement: found.placement };
}

let opened = 0;
/** A photo open in the store with `canvas` under the shape, and its canvas page. */
function open(canvas: Step) {
  const id = `photo-${opened++}`;
  const raw: PhotoDocument = {
    steps: [canvas, SHAPE],
    groups: {},
    selection: { kind: 'output' },
  };
  store().addPhotos([
    {
      id,
      name: 'large.jpg',
      source: SOURCE,
      ...settle(raw, raw),
      createdAt: 0,
      updatedAt: 0,
    },
  ]);
  return id;
}

const photoOf = (id: string) => {
  const photo = store().photos[id];
  if (!photo) throw new Error(id);
  return photo;
};

/** What a worker that has drawn only the photo as opened, then previews `canvas` at 2048 px, has said. */
function previewing(id: string, canvasId: string, estimate: number[]) {
  store().setComputing(id, true);
  store().setStepPreview(id, canvasId, {
    chain: 'new',
    width: estimate[0],
    height: estimate[1],
  });
}

describe('the canvas the layers draw on, a large photo just edited', () => {
  for (const [name, canvas, size, estimate] of [
    [
      'cropped',
      step('crop', 'crop', {
        area: { x: 0.1234, y: 0.2, width: 0.4321, height: 0.61 },
      }),
      { width: 2593, height: 2440 },
      [2592, 2441],
    ],
    [
      'resized',
      step('resize', 'resize', { mode: 'scale', scale: 37 }),
      { width: 2220, height: 1480 },
      [2221, 1479],
    ],
    [
      'rotated',
      step('turn', 'transform', { rotate: 90, angle: 3.3, edges: 'expand' }),
      { width: 4339, height: 6220 },
      [4338, 6221],
    ],
  ] as const) {
    it(`is the full-size canvas once ${name}, before it is drawn and while it is previewed`, () => {
      const id = open(canvas);
      // Not drawn yet: the worker has the photo as opened.
      store().setComputing(id, true);
      expect(layerFrame(photoOf(id))).toEqual(size);
      // Previewed on a 2048 px copy: an estimate of the full size.
      previewing(id, canvas.id, [...estimate]);
      expect(layerFrame(photoOf(id))).toEqual(size);
    });

    it(`writes full-size pixels with Reveal All, Fit Artboard and Trim Marks once ${name}`, () => {
      const id = open(canvas);
      previewing(id, canvas.id, [...estimate]);

      const photo = photoOf(id);
      const frame = layerFrame(photo);
      // The same edits as on the canvas at full size, which the shape
      // reaches 10% past: the canvas grows to 110% of it.
      const revealed = revealAll(photo, frame);
      expect(stepsOf(revealed)).toEqual(stepsOf(revealAll(photo, size)));
      expect(revealed?.result).toEqual({
        width: Math.ceil(size.width * 1.1 - 0.05),
        height: Math.ceil(size.height * 1.1 - 0.05),
      });

      const page = setArtboards(photo, [{ name: 'Page', x: 0, y: 0, ...size }]);
      const paged = page ? settle(photo, page) : photo;
      const fitted = fitArtboard(paged, frame, 0, ['shape']);
      expect(fitted?.result).toEqual(
        fitArtboard(paged, size, 0, ['shape'])?.result,
      );
      expect(fitted?.result.width).toBeGreaterThan(size.width / 2 - 2);

      const marks = createTrimMarks(photo, frame, ['shape'], { length: 24 });
      const asIfFull = createTrimMarks(photo, size, ['shape'], { length: 24 });
      expect(marks && drawnPath(settle(photo, marks), marks.result)).toEqual(
        asIfFull && drawnPath(settle(photo, asIfFull), asIfFull.result),
      );
    });
  }

  it('takes a trim’s drawn size once it is drawn, and waits for it while it is drawn', async () => {
    const id = open(step('trim', 'trim', {}));
    store().setStepResult(id, 'trim', {
      width: 5000,
      height: 3500,
      thumbUrl: '',
      passthrough: false,
      summary: '',
      chain: 'drawn',
    });
    store().setComputing(id, false);
    expect(layerFrame(photoOf(id))).toEqual({ width: 5000, height: 3500 });
    await frameSettled(id);

    // Being drawn again: the drawn size may be old, so an edit waits.
    store().setComputing(id, true);
    let settled = false;
    const waiting = frameSettled(id).then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    store().setComputing(id, false);
    await waiting;
    expect(settled).toBe(true);
  });
});
