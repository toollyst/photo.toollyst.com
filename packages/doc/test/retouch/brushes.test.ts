import type { Paper } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  expandAppearance,
  featuresFor,
  isBrushed,
  isFlowProblem,
  jobOf,
  outlineStrokeFlow,
  type PhotoDocument,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };
const PATH_TOOL = 'layer:path';

/** A blue dot (the brush's artwork) and a path across the picture. */
function brushed(values: Record<string, unknown> = {}, open = true) {
  const dot = layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'ellipse',
      fill: '#0000ff',
      placement: { x: 0, y: 0, width: 0.05, height: 0.1, rotation: 0 },
    },
  });
  const line = layered(dot.photo, PATH_TOOL, {
    values: {
      path: [
        {
          closed: !open,
          points: [
            { x: 0, y: 0.5 },
            { x: 1, y: 0.5 },
            ...(open ? [] : [{ x: 0.5, y: 1 }]),
          ],
        },
      ],
      placement: { x: 0.1, y: 0.4, width: 0.8, height: 0.2, rotation: 0 },
      fill: '#00ff00',
      strokeWidth: 10,
      stroke: '#ff0000',
      brushType: 'scatter',
      brushArt: dot.id,
      ...values,
    },
  });
  return { photo: line.photo, id: line.id, dot: dot.id };
}

const stepOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step;
};

describe('a brushed outline', () => {
  it('carries its artwork in its job, so a change to it redraws the path', () => {
    const { photo, id, dot } = brushed();
    const job = jobOf(photo, stepOf(photo, id));
    expect(Object.keys(job.clips ?? {})).toEqual([dot]);
    expect(job.clips?.[dot]?.[0].layers.some((l) => l.kind === 'shape')).toBe(
      true,
    );
    expect(isBrushed(stepOf(photo, id))).toBe(true);
    const plain = brushed({ brushType: 'none' });
    expect(jobOf(plain.photo, stepOf(plain.photo, plain.id)).clips).toBe(
      undefined,
    );
    expect(isBrushed(stepOf(plain.photo, plain.id))).toBe(false);
  });

  it('expands into its artwork’s copies, the open line gone', () => {
    const { photo, id } = brushed();
    const edit = expandAppearance(photo, id, FRAME);
    expect(edit?.label).toBe('Expand appearance');
    const now = after(photo, edit);
    // 800 px of line at 50 px a copy: every 50 px from one end to the other.
    expect(edit?.result).toHaveLength(17);
    expect(now.steps.some((step) => step.id === id)).toBe(false);
    const copy = stepOf(now, edit?.result?.[0] ?? '');
    expect(copy.toolId).toBe(PATH_TOOL);
    expect(copy.values).toMatchObject({
      fill: '#0000ff',
      strokeWidth: 0,
      brushType: 'none',
      fillStyle: 'solid',
    });
    expect(isBrushed(copy)).toBe(false);
    expect(now.selection).toEqual({
      kind: 'step',
      stepId: edit?.result?.[16],
    });
  });

  it('keeps a filled outline’s fill under them, without its outline', () => {
    const { photo, id } = brushed({}, false);
    const edit = expandAppearance(photo, id, FRAME);
    expect(edit?.result?.[0]).toBe(id);
    const own = stepOf(after(photo, edit), id);
    expect(own.values).toMatchObject({ strokeWidth: 0, brushType: 'none' });
    expect((edit?.result ?? []).length).toBeGreaterThan(1);
  });

  it('expands a calligraphic nib into a path in the outline’s color', () => {
    const { photo, id } = brushed({ brushType: 'calligraphic' });
    const edit = expandAppearance(photo, id, FRAME);
    expect(edit?.result).toHaveLength(1);
    const made = stepOf(after(photo, edit), edit?.result?.[0] ?? '');
    expect(made.values).toMatchObject({ fill: '#ff0000', strokeWidth: 0 });
  });

  it('does not expand paint: bristles, or a missing artwork', () => {
    const bristle = brushed({ brushType: 'bristle' });
    expect(expandAppearance(bristle.photo, bristle.id, FRAME)).toBeNull();
    const gone = brushed({ brushArt: 'gone' });
    expect(expandAppearance(gone.photo, gone.id, FRAME)).toBeNull();
  });

  it('outlines its stroke as its artwork, as Expand appearance does', async () => {
    const { photo, id } = brushed();
    const ports = {
      frame: FRAME,
      paper: async (): Promise<Paper> => {
        throw new Error('not needed');
      },
    };
    const flow = await outlineStrokeFlow(photo, id, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(photo, []);
    expect(edit?.label).toBe('Outline stroke');
    expect(typeof edit?.result).toBe('string');
    expect(after(photo, edit).steps.some((step) => step.id === id)).toBe(false);
  });

  it('outlines a calligraphic nib as one filled path in its color', async () => {
    const { photo, id } = brushed({
      brushType: 'calligraphic',
      brushAngle: 0,
      brushRoundness: 20,
    });
    const flow = await outlineStrokeFlow(photo, id, {
      frame: FRAME,
      paper: async () => paper as unknown as Paper,
    });
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(photo, []);
    const made = stepOf(after(photo, edit), edit?.result as string);
    expect(made.values).toMatchObject({ fill: '#ff0000', strokeWidth: 0 });
    // The nib lies across, a fifth of 50 px thick: a 10 px band, 800 long.
    const box = made.values.placement as { width: number; height: number };
    expect(box.width * FRAME.width).toBeGreaterThan(800);
    expect(box.height * FRAME.height).toBeCloseTo(10, 0);
  });

  it('offers Expand appearance on a brushed outline', () => {
    const { photo, id } = brushed();
    const ids = featuresFor(photo, { picked: [id] }).map((each) => each.id);
    expect(ids).toContain('expand-appearance');
  });
});
