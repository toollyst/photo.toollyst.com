import type { Area } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  areaJob,
  askNoise,
  CROP_TOOL,
  changeEdge,
  insertStep,
  noiseJob,
  type PhotoDocument,
  selectArea,
  settleOn,
  TURN_TOOL,
  withNoise,
} from '../../src';

const SIZE = { width: 1200, height: 800 };
const OF = { source: SIZE };
const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};
const HALF = { x: 0.5, y: 0, width: 0.5, height: 0.5 };
const RECT = {
  kind: 'rect' as const,
  rect: { x: 0.2, y: 0.2, width: 0.4, height: 0.4 },
};

const add =
  (toolId: string, values: Record<string, unknown> = {}) =>
  (photo: PhotoDocument) =>
    insertStep(
      { ...photo, selection: { kind: 'output' } },
      {
        toolId,
        index: photo.steps.length,
        values: values as never,
        others: [],
      },
    );

function make(...edits: ReturnType<typeof add>[]): PhotoDocument {
  return edits.reduce((photo, edit) => {
    const made = edit(photo);
    if (!made) throw new Error('no edit');
    return settleOn(photo, made, SIZE);
  }, EMPTY);
}

/** With a selection whose edge is found again in the picture as it is now. */
function refined(photo: PhotoDocument): PhotoDocument {
  const drawn = selectArea(photo, RECT);
  const area = drawn?.area as Area;
  const edge = changeEdge({ ...photo, area }, { radius: 2 }, SIZE);
  return { ...photo, area: edge?.area as Area };
}

const on = (job: ReturnType<typeof noiseJob>) =>
  job?.under
    .filter(({ enabled }) => enabled)
    .map(({ layers }) => layers[0].kind);

describe('where the noise of a picture is read', () => {
  it('is that picture while nothing is cut off, whatever size it is made', () => {
    const adjusted = make(add('layer:adjust', { exposure: 1 }));
    const sized = make(
      add('layer:adjust', { exposure: 1 }),
      add('layer:resize', { scale: 50 }),
      add(TURN_TOOL, { rotate: 90 }),
    );
    for (const photo of [EMPTY, adjusted, sized]) {
      expect(noiseJob(photo, undefined, OF)).toBeNull();
    }
  });

  it('is the photo before it was cropped or straightened, with what is on it', () => {
    for (const cut of [
      add(CROP_TOOL, { area: HALF }),
      add(TURN_TOOL, { angle: 4 }),
    ]) {
      const photo = make(add('layer:adjust', { exposure: 1 }), cut);
      const job = noiseJob(photo, undefined, OF);
      expect(job?.by).toBe(1);
      expect(on(job)).toContain('adjust');
      expect(on(job)).not.toContain('crop');
    }
  });

  it('is that however it is cropped, and as much less as it was made smaller', () => {
    const at = (width: number, scale?: number) =>
      noiseJob(
        make(
          add('layer:adjust', { exposure: 1 }),
          add(CROP_TOOL, { area: { ...HALF, x: 0.1, width } }),
          ...(scale ? [add('layer:resize', { scale })] : []),
        ),
        undefined,
        OF,
      );
    const kinds = on(at(0.61));
    expect(on(at(0.15))).toEqual(kinds);
    expect(on(at(0.61, 50))).toEqual(kinds);
    expect(at(0.61, 50)?.by).toBeCloseTo(0.5, 2);
    expect(at(0.61, 200)?.by).toBe(1);
  });

  it('is only of the steps the edge is found again in', () => {
    const first = refined(
      make(
        add('layer:adjust', { exposure: 1 }),
        add(CROP_TOOL, { area: HALF }),
      ),
    );
    const over = add('layer:levels', { gamma: 2 })(first);
    const photo = { ...first, ...over } as PhotoDocument;
    const { from } = askNoise(photo, OF).ask as { from?: never };
    expect(on(from as never)).toEqual(['adjust']);
    // What it was before the levels, by the same name.
    expect(from).toEqual((askNoise(first, OF).ask as { from?: never }).from);
  });

  it('runs no model: with one under it, it is what shows', () => {
    const under = (values: Record<string, unknown>) =>
      make(add('layer:adjust', values), add(CROP_TOOL, { area: HALF }));
    expect(
      noiseJob(under({ exposure: 1, mask: 'subject' }), undefined, OF),
    ).toBeNull();
    // The photo's own noise reduction is under every crop: the same answer.
    const cropped = under({ exposure: 1 });
    const cleaned = {
      ...cropped,
      steps: [
        {
          id: 'clean',
          toolId: 'layer:denoise',
          enabled: true,
          values: {},
          overrides: {},
          photoSide: true as const,
        },
        ...cropped.steps,
      ],
    };
    expect(on(noiseJob(cleaned, undefined, OF))).toEqual(['denoise', 'adjust']);
    // Hidden, or over what the edge is found in, it is none of it.
    const photo = make(
      add('layer:adjust', { exposure: 1 }),
      add('layer:cutout'),
      add(CROP_TOOL, { area: HALF }),
    );
    expect(noiseJob(photo, undefined, OF)).toBeNull();
    const { from } = askNoise(
      {
        ...refined({
          ...photo,
          steps: photo.steps.filter(({ toolId }) => toolId !== 'layer:cutout'),
        }),
        steps: photo.steps,
      },
      OF,
    ).ask as { from?: never };
    expect(on(from as never)).toEqual(['adjust']);
  });

  it('goes with every edge of an area found again in the photo, and no other', () => {
    const cropped = make(
      add('layer:adjust', { exposure: 1 }),
      add(CROP_TOOL, { area: HALF }),
    );
    const own = refined(cropped);
    const area: Area = {
      parts: [
        { op: 'add', shape: { kind: 'area', area: own.area as Area } },
        { op: 'add', shape: RECT },
      ],
      feather: 0,
      invert: false,
      modify: [
        {
          kind: 'edge',
          specks: 0,
          even: 3,
          radius: 0,
          contrast: 0,
          move: 1,
        },
      ],
    };
    const photo = { ...cropped, area };
    const job = areaJob(photo);
    if (!job) throw new Error('nothing selected');
    const made = withNoise(photo, job, OF);
    const inner = made.parts[0].shape;
    if (inner.kind !== 'area') throw new Error(inner.kind);
    expect(inner.area.modify).toMatchObject([
      { kind: 'edge', noise: { by: 1 } },
    ]);
    expect(made.modify?.[0]).not.toHaveProperty('noise');
    expect(made.under).toEqual(job.under);
    // On the photo as it is, nothing is added.
    const whole = refined(make(add('layer:adjust', { exposure: 1 })));
    const plain = areaJob(whole);
    expect(plain && withNoise(whole, plain, OF)).toEqual(plain);
  });
});
