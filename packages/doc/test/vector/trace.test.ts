import { readSvg, type TraceJob, type TraceSettings } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  isFlowProblem,
  JOINED_SUBPATHS,
  joinColors,
  type PhotoDocument,
  TRACE_NAME,
  traceFlow,
  traceJob,
} from '../../src';
import { after, EMPTY, layered, tools } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

/** A trace as VTracer writes one: white with a hole, a red disc, a blue square with a hole. */
const TRACED = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: visioncortex VTracer 1.0.0-alpha.4 -->
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="200" height="100">
<path d="M0,0L200,0L200,100L0,100ZM10,10L40,10L40,40L10,40Z" fill="#FFFFFF"/>
<path d="M10,10L40,10L40,40L10,40Z" fill="#DC1414"/>
<path d="M100,10L150,10L150,60L100,60ZM120,30L130,30L130,40L120,40Z" fill="#1428DC"/>
<path d="M120,30L130,30L130,40L120,40Z" fill="#FFFFFF"/>
</svg>`;

/** A file of `count` little squares of one color. */
function squares(count: number, color = '#000000') {
  const paths = Array.from({ length: count }, (_, i) => {
    const x = (i % 100) * 2;
    const y = Math.floor(i / 100) * 2;
    return `<path d="M${x},${y}L${x + 1},${y}L${x + 1},${y + 1}Z" fill="${color}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">${paths.join('')}</svg>`;
}

function portsFor(svg: string) {
  const asked: { job: TraceJob; settings: TraceSettings }[] = [];
  return {
    asked,
    frame: FRAME,
    trace: async (job: TraceJob, settings: TraceSettings) => {
      asked.push({ job, settings });
      return svg;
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

describe('joinColors', () => {
  it('joins each color’s paths into one, filled even-odd, in the order colors come', () => {
    const joined = joinColors(readSvg(TRACED));
    const items = joined.groups[0].items;
    expect(
      items.map((item) =>
        item.type === 'path' && item.fill?.kind === 'color'
          ? [item.fill.color, item.path.length, item.fillRule]
          : null,
      ),
    ).toEqual([
      ['#ffffff', 3, 'evenodd'],
      ['#dc1414', 1, 'evenodd'],
      ['#1428dc', 2, 'evenodd'],
    ]);
  });

  it('starts another path of the color when one would hold too much', () => {
    const drawing = readSvg(squares(JOINED_SUBPATHS + 10), { maxItems: 5000 });
    expect(drawing.skipped).toEqual([]);
    const items = joinColors(drawing).groups[0].items;
    expect(
      items.map((item) => (item.type === 'path' ? item.path.length : 0)),
    ).toEqual([JOINED_SUBPATHS, 10]);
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
        portsFor(
          '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="5"/>',
        ),
      ),
    ).toEqual({ problem: 'empty' });
  });

  it('keeps every shape and point, however many', async () => {
    // Past what a trace once turned down (20,000 shapes, 48,000 points).
    const many = 25_000;
    const flow = await traceFlow(
      EMPTY,
      { preset: 'photo' },
      portsFor(squares(many)),
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const done = after(EMPTY, flow.make(EMPTY, []));
    const paths = pathSteps(done);
    expect(paths).toHaveLength(Math.ceil(many / JOINED_SUBPATHS));
    const subpaths = paths.reduce(
      (sum, step) => sum + (step.values.path as unknown[]).length,
      0,
    );
    expect(subpaths).toBe(many);
  });
});
