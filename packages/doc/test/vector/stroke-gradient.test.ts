import type { Paper } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  expandAppearance,
  featuresFor,
  isFlowProblem,
  outlineStrokeFlow,
  type PhotoDocument,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/*
 * Illustrator's gradient on a stroke kept by Outline stroke and Expand
 * Appearance: within it, a gradient filling the outlined path; along or
 * across it, a path for each band in its color.
 */

const FRAME = { width: 400, height: 400 };
const ports = { frame: FRAME, paper: async () => paper as unknown as Paper };

const stepOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error(`no ${id}`);
  return step;
};

function outlined(strokeGradient: string) {
  return layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: 'transparent',
      strokeWidth: 5,
      stroke: '#ff0000',
      strokeGradient,
      strokeGradientEnd: '#0000ff',
      strokeGradientAngle: 45,
      placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
    },
  });
}

describe('a gradient on a stroke', () => {
  it('within it, Outline stroke fills the path with the gradient', async () => {
    const { photo, id } = outlined('within');
    const flow = await outlineStrokeFlow(photo, id, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(photo, []);
    const made = stepOf(after(photo, edit), edit?.result as string);
    expect(made.values).toMatchObject({
      fillStyle: 'gradient',
      fill: '#ff0000',
      fillEnd: '#0000ff',
      fillAngle: 45,
      strokeWidth: 0,
    });
  });

  it('along it, Outline stroke makes a path for each band, start to end', async () => {
    const { photo, id } = outlined('along');
    const flow = await outlineStrokeFlow(photo, id, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(photo, []);
    const made = after(photo, edit).steps.filter(
      (step) => step.toolId === 'layer:path',
    );
    expect(made.length).toBeGreaterThan(20);
    const fills = made.map((step) => step.values.fill);
    expect(fills[0]).toMatch(/^#f[cdef]0[0-9a-f]{3}$/);
    expect(fills.at(-1)).toMatch(/^#0[0-9a-f]{3}f[cdef]$/);
    expect(new Set(fills).size).toBe(fills.length);
  });

  it('across it, Expand Appearance makes a path for each band', () => {
    const { photo, id } = outlined('across');
    expect(
      featuresFor(photo, { picked: [id] }).map((each) => each.id),
    ).toContain('expand-appearance');
    const edit = expandAppearance(photo, id, FRAME);
    expect(edit?.result.length).toBeGreaterThan(10);
  });
});
