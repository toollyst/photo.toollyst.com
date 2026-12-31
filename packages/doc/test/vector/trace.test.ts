import type { TracedPicture, TraceJob, TraceSettings } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  isFlowProblem,
  type PhotoDocument,
  TRACE_NAME,
  tracedPoints,
  traceFlow,
  traceJob,
} from '../../src';
import { after, EMPTY, layered, tools } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

const corners = (...at: [number, number][]) => ({
  closed: true,
  points: at.map(([x, y]) => ({ x, y })),
});

/** A trace: white with a hole, a red square there, a blue one with a hole. */
const TRACED: TracedPicture = {
  preset: 'logo',
  width: 200,
  height: 100,
  shapes: [
    {
      color: '#ffffff',
      path: [
        corners([0, 0], [200, 0], [200, 100], [0, 100]),
        corners([10, 10], [40, 10], [40, 40], [10, 40]),
      ],
    },
    {
      color: '#dc1414',
      path: [corners([10, 10], [40, 10], [40, 40], [10, 40])],
    },
    {
      color: '#1428dc',
      path: [
        corners([100, 10], [150, 10], [150, 60], [100, 60]),
        corners([120, 30], [130, 30], [130, 40], [120, 40]),
      ],
    },
  ],
};

function portsFor(traced: TracedPicture) {
  const asked: { job: TraceJob; settings: TraceSettings }[] = [];
  return {
    asked,
    frame: FRAME,
    trace: async (job: TraceJob, settings: TraceSettings) => {
      asked.push({ job, settings });
      return traced;
    },
  };
}

const pathSteps = (photo: PhotoDocument) =>
  photo.steps.filter((step) => step.toolId === 'layer:path');

describe('traceJob', () => {
  const { photo, id } = layered(EMPTY, 'layer:shape');
  const withCrop = layered(photo, 'layer:crop').photo;

  it('looks at what shows: every step but export settings', () => {
    const job = traceJob(withCrop);
    expect(job?.under.map((each) => each.id)).toEqual(
      withCrop.steps.map((step) => step.id),
    );
    expect(job?.jobs).toBeUndefined();
  });

  it('or at one layer alone, on what shows', () => {
    const job = traceJob(withCrop, id);
    expect(job?.jobs?.map((each) => each.id)).toEqual([id]);
    expect(job?.under.length).toBe(withCrop.steps.length);
  });

  it('is null for a layer the photo does not have', () => {
    expect(traceJob(withCrop, 'nope')).toBeNull();
  });
});

describe('tracedPoints', () => {
  it('counts the points of every shape', () => {
    expect(tracedPoints(TRACED)).toBe(20);
  });
});

describe('traceFlow', () => {
  it('traces what shows into filled paths on one layer on top: one undo', async () => {
    const { photo } = layered(EMPTY, 'layer:text');
    const ports = portsFor(TRACED);
    const flow = await traceFlow(photo, { preset: 'logo', colors: 3 }, ports);
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    expect(ports.asked).toHaveLength(1);
    expect(ports.asked[0].settings).toEqual({ preset: 'logo', colors: 3 });
    expect(ports.asked[0].job.jobs).toBeUndefined();

    const edit = flow.make(photo, []);
    expect(edit?.label).toBe(TRACE_NAME);
    const done = after(photo, edit);
    const layerId = edit?.result.layerId ?? '';
    expect(done.groups[layerId]).toMatchObject({
      name: TRACE_NAME,
      board: true,
    });
    expect(tools(done)).toEqual([
      BOARD_TOOL,
      'layer:text',
      BOARD_TOOL,
      'layer:path',
      'layer:path',
      'layer:path',
    ]);
    const paths = pathSteps(done);
    expect(edit?.result.stepIds).toEqual(paths.map((step) => step.id));
    expect(paths.map((step) => step.values.fill)).toEqual([
      '#ffffff',
      '#dc1414',
      '#1428dc',
    ]);
    expect(paths.every((step) => step.values.fillRule === 'evenodd')).toBe(
      true,
    );
    // The trace's 200 × 100 fills the 1000 × 500 frame.
    expect(paths[0].values.placement).toMatchObject({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
    expect(done.selection).toEqual({ kind: 'group', groupId: layerId });
  });

  it('traces one layer alone', async () => {
    const { photo, id } = layered(EMPTY, 'layer:shape');
    const ports = portsFor(TRACED);
    await traceFlow(photo, { preset: 'sketch', from: id }, ports);
    expect(ports.asked[0].job.jobs?.map((each) => each.id)).toEqual([id]);
  });

  it('says why when there is nothing to trace or nothing traced', async () => {
    expect(
      await traceFlow(
        EMPTY,
        { preset: 'logo', from: 'nope' },
        portsFor(TRACED),
      ),
    ).toEqual({ problem: 'nothing' });
    expect(
      await traceFlow(
        EMPTY,
        { preset: 'logo' },
        portsFor({ preset: 'logo', width: 10, height: 5, shapes: [] }),
      ),
    ).toEqual({ problem: 'empty' });
  });

  it('keeps every shape and point, however many', async () => {
    const many = 25_000;
    const path = Array.from({ length: many }, (_, i) => {
      const x = (i % 100) * 2;
      const y = Math.floor(i / 100) * 2;
      return corners([x, y], [x + 1, y], [x + 1, y + 1]);
    });
    const flow = await traceFlow(
      EMPTY,
      { preset: 'photo' },
      portsFor({
        preset: 'photo',
        width: 200,
        height: 500,
        shapes: [{ color: '#000000', path }],
      }),
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const paths = pathSteps(after(EMPTY, flow.make(EMPTY, [])));
    expect(paths).toHaveLength(1);
    expect(paths[0].values.path).toHaveLength(many);
  });
});
