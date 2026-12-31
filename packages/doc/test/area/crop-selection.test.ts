import type { Area, AreaJob, Rect } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  cropFrame,
  cropToRect,
  cropToSelectionFlow,
  isFlowProblem,
  type PhotoDocument,
  piecesToDraw,
  selectArea,
  settleOn,
} from '../../src';
import { add, after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 2000, height: 1000 };

const crops = (photo: PhotoDocument) =>
  photo.steps.filter((step) => step.toolId === 'layer:crop');

const selected = (photo: PhotoDocument, rect: Rect) =>
  after(photo, selectArea(photo, { kind: 'rect', rect }));

/** A window that measures every selection as `bounds`. */
const ports = (bounds: Rect | null) => {
  const asked: AreaJob[] = [];
  return {
    asked,
    ports: {
      frame: FRAME,
      areaBounds: async (job: AreaJob) => {
        asked.push(job);
        return bounds;
      },
    },
  };
};

/** A subject whose edge was found again, both kept as they came to. */
function selectedBySubject(): PhotoDocument {
  const area: Area = {
    parts: [{ op: 'add', shape: { kind: 'subject', upTo: 'photo' } }],
    feather: 0,
    invert: false,
    modify: [
      {
        kind: 'edge',
        specks: 0,
        even: 0,
        radius: 0.5,
        contrast: 0,
        move: 0,
        soft: true,
        upTo: 'photo',
      },
    ],
  };
  const photo = { ...EMPTY, area };
  return {
    ...photo,
    drawn: piecesToDraw(photo).map(({ name }) => ({
      of: name,
      shape: {
        kind: 'pixels',
        asset: name,
        bounds: { x: 0.1, y: 0.2, width: 0.8, height: 0.7 },
      },
    })),
  };
}

describe('crop to the selection', () => {
  it('cuts the canvas to the box round the selection, the selection kept on what it was on', async () => {
    const photo = selected(EMPTY, {
      x: 0.25,
      y: 0.5,
      width: 0.5,
      height: 0.25,
    });
    const { ports: window, asked } = ports({
      x: 0.25,
      y: 0.5,
      width: 0.5,
      height: 0.25,
    });
    const flow = await cropToSelectionFlow(photo, window);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(asked[0].parts[0].shape).toMatchObject({ kind: 'rect' });
    const edit = flow.make(photo, []);
    expect(edit?.label).toBe('Crop');
    if (!edit) throw new Error('no crop');
    const now = settleOn(photo, edit, FRAME);
    expect(crops(now)).toHaveLength(1);
    expect(crops(now)[0].values).toMatchObject({
      area: { x: 0.25, y: 0.5, width: 0.5, height: 0.25 },
      aspect: 'free',
    });
    expect(cropFrame(now, FRAME)).toEqual({
      x: 500,
      y: 500,
      width: 1000,
      height: 250,
    });
    // The selection is all of the new canvas: where it was on the picture.
    expect(now.area?.parts[0].shape).toEqual({
      kind: 'rect',
      rect: { x: 0, y: 0, width: 1, height: 1 },
    });
  });

  it('what the selection came to goes with it: nothing is found again', () => {
    const photo = selectedBySubject();
    const edit = cropToRect(
      photo,
      FRAME,
      { x: 0.1, y: 0.2, width: 0.8, height: 0.7 },
      [],
    );
    if (!edit) throw new Error('no crop');
    const now = settleOn(photo, edit, FRAME);
    expect(now.drawn).toHaveLength(2);
    expect(piecesToDraw(now)).toEqual([]);
  });

  it('takes the box within the free crop that makes the canvas', () => {
    const cropped = add(EMPTY, 'layer:crop', {
      values: { area: { x: 0.5, y: 0, width: 0.5, height: 1 }, aspect: 'free' },
    });
    const frame = { width: 1000, height: 1000 };
    const now = after(
      cropped,
      cropToRect(
        cropped,
        frame,
        { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
        [],
      ),
    );
    expect(crops(now)).toHaveLength(1);
    expect(crops(now)[0].values.area).toEqual({
      x: 0.75,
      y: 0.5,
      width: 0.25,
      height: 0.5,
    });
  });

  it('adds a crop of its own after a crop to a ratio', () => {
    const square = add(EMPTY, 'layer:crop', {
      values: { area: { x: 0, y: 0, width: 1, height: 1 }, aspect: '1:1' },
    });
    const now = after(
      square,
      cropToRect(
        square,
        { width: 1000, height: 1000 },
        { x: 0, y: 0, width: 0.5, height: 0.5 },
        [],
      ),
    );
    expect(crops(now).map((step) => step.values.aspect)).toEqual([
      '1:1',
      'free',
    ]);
    expect(cropFrame(now, FRAME)).toEqual({
      x: 500,
      y: 0,
      width: 500,
      height: 500,
    });
  });

  it('keeps the layers on their pixels', () => {
    const { photo, id } = layered(EMPTY, 'layer:shape', {
      values: {
        placement: { x: 0.5, y: 0.5, width: 0.1, height: 0.2, rotation: 0 },
      },
    });
    const edit = cropToRect(
      photo,
      FRAME,
      { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
      [],
    );
    if (!edit) throw new Error('nothing');
    const now = settleOn(photo, edit, FRAME);
    const shape = now.steps.find((step) => step.id === id);
    expect(shape?.values.placement).toMatchObject({
      x: 0,
      y: 0,
      width: 0.2,
      height: 0.4,
    });
  });

  it('has nothing to do without a selection, or one that covers nothing or everything', async () => {
    expect(await cropToSelectionFlow(EMPTY, ports(null).ports)).toEqual({
      problem: 'nothing',
    });
    const photo = selected(EMPTY, { x: 0, y: 0, width: 1, height: 1 });
    expect(await cropToSelectionFlow(photo, ports(null).ports)).toEqual({
      problem: 'empty',
    });
    expect(
      await cropToSelectionFlow(
        photo,
        ports({ x: 0, y: 0, width: 1, height: 1 }).ports,
      ),
    ).toEqual({ problem: 'nothing' });
  });
});
