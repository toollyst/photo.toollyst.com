import {
  mapPath,
  type Outline,
  outlinesAt,
  type Paper,
  type PathData,
} from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  type Flow,
  INSTANCE_TOOL,
  intertwineFlow,
  isFlowProblem,
  type PhotoDocument,
} from '../src';
import { after, EMPTY, layered } from './fixtures';

const FRAME = { width: 1000, height: 500 };
const lib = paper as unknown as Paper;
const ports = { frame: FRAME, paper: async () => lib };

/** The edit a flow made of `photo`, settled. */
async function done<R>(flow: Promise<Flow<R>>, photo: PhotoDocument) {
  const got = await flow;
  if (isFlowProblem(got)) throw new Error(got.problem);
  const edit = got.make(photo, []);
  return { photo: after(photo, edit), result: edit?.result as R };
}

/** A ring 400 px across, a stroke 20 px wide with no fill, centered at `x`. */
const ring = (photo: PhotoDocument, x: number) =>
  layered(photo, 'layer:shape', {
    values: {
      shape: 'ellipse',
      fill: 'transparent',
      strokeWidth: 4,
      placement: { x: x - 0.2, y: 0.1, width: 0.4, height: 0.8, rotation: 0 },
    },
  });

/** Two rings crossing at (0.4, 0.154) and (0.4, 0.846). */
function chain() {
  const a = ring(EMPTY, 0.3);
  const b = ring(a.photo, 0.5);
  return { photo: b.photo, under: a.id, over: b.id };
}

const TOP = { x: 0.4, y: 0.154 };
const BOTTOM = { x: 0.4, y: 0.846 };

describe('Intertwine', () => {
  it('shows the ring under in front where they cross there, and only there', async () => {
    const { photo, under, over } = chain();
    const made = await done(intertwineFlow(photo, TOP, ports), photo);
    const order = made.photo.steps.map((step) => step.id);
    const copy = made.photo.steps.find((step) => step.id === made.result);
    expect(copy).toMatchObject({
      toolId: INSTANCE_TOOL,
      values: { of: under, mask: 'path', maskFeather: 0 },
    });
    // Right above the ring over, on its layer.
    expect(order.indexOf(made.result as string)).toBe(order.indexOf(over) + 1);
    expect(copy?.groupId).toBe(
      made.photo.steps.find((step) => step.id === over)?.groupId,
    );
    // Cut to this crossing: not the other one.
    const mask: Outline = {
      path: mapPath(copy?.values.maskPath as PathData, (point) => ({
        x: point.x * FRAME.width,
        y: point.y * FRAME.height,
      })),
      fillRule: 'nonzero',
    };
    const px = ({ x, y }: { x: number; y: number }) => ({
      x: x * FRAME.width,
      y: y * FRAME.height,
    });
    expect(outlinesAt(lib, [mask], px(TOP))).toEqual([0]);
    expect(outlinesAt(lib, [mask], px(BOTTOM))).toEqual([]);

    // Again there: the copy goes, the ring over in front again.
    const back = await done(intertwineFlow(made.photo, TOP, ports), made.photo);
    expect(back.result).toBeNull();
    expect(back.photo.steps.map((step) => step.id)).toEqual(
      photo.steps.map((step) => step.id),
    );
  });

  it('needs two that draw where it is done', async () => {
    const { photo } = chain();
    // Inside both rings' holes, and on one ring only.
    for (const at of [
      { x: 0.4, y: 0.5 },
      { x: 0.1, y: 0.5 },
    ]) {
      const got = await intertwineFlow(photo, at, ports);
      expect(got).toEqual({ problem: 'nothing' });
    }
  });
});
