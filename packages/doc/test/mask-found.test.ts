import type {
  AnswerJob,
  Area,
  AreaAnswer,
  AreaJob,
  AreaShape,
  FormValues,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type AreaUses,
  areaUses,
  changeEdge,
  type Flow,
  isFlowProblem,
  jobsOf,
  keepEdgesFlow,
  layHereFlow,
  maskFlow,
  maskNow,
  maskPartFlow,
  maskRows,
  type PhotoDocument,
  refindFlow,
  runsModel,
  type Step,
  selectArea,
  transformSteps,
} from '../src';
import { after, EMPTY, layered } from './fixtures';

/*
 * What a mask finds in the picture: once, kept as pixels with what was
 * looked for, whether a selection is made a mask or a part is added to one.
 */

const FRAME = { width: 600, height: 400 };

/** The window: every mask asked for is an asset of its own, but where nothing is found. */
function window(nothing: (job: AreaJob) => boolean = () => false) {
  const masks: AreaJob[] = [];
  const asks: AnswerJob[] = [];
  return {
    masks,
    asks,
    ports: {
      frame: FRAME,
      combine: async () => [],
      maskAsset: async (job: AreaJob) => {
        masks.push(job);
        if (nothing(job)) return null;
        return {
          assetId: `mask-${masks.length}`,
          bounds: { x: 0, y: 0, width: 1, height: 0.5 },
        };
      },
      answer: async (job: AnswerJob): Promise<AreaAnswer> => {
        asks.push(job);
        if (job.ask.kind === 'people') {
          return {
            kind: 'people',
            people: {
              persons: [{ box: { x: 0.4, y: 0.2, width: 0.2, height: 0.8 } }],
            },
          } as unknown as AreaAnswer;
        }
        return { kind: 'color', color: '#336699' } as AreaAnswer;
      },
    },
  };
}

async function done<R>(
  photo: PhotoDocument,
  flow: Promise<Flow<R>>,
): Promise<PhotoDocument> {
  const made = await flow;
  if (isFlowProblem(made)) throw new Error(made.problem);
  return after(photo, made.make(photo, []));
}

const lit = layered(EMPTY, 'layer:adjust', {
  onSelected: true,
  values: { exposure: 10 },
}).photo;

const select = (photo: PhotoDocument, ...shapes: AreaShape[]) =>
  shapes.reduce(
    (now, shape, index) =>
      after(now, selectArea(now, shape, index ? 'add' : 'replace')),
    photo,
  );

const RECT: AreaShape = {
  kind: 'rect',
  rect: { x: 0.6, y: 0.6, width: 0.3, height: 0.3 },
};

const adjustHere = (photo: PhotoDocument, ports: ReturnType<typeof window>) => {
  const uses: AreaUses = areaUses(photo, { box: null, frame: FRAME });
  return layHereFlow(
    photo,
    { toolId: 'layer:adjust', values: { brightness: -30 }, use: uses.adjust },
    ports.ports,
  );
};

const selected = (photo: PhotoDocument): Step => {
  const { selection } = photo;
  const step =
    selection.kind === 'step' &&
    photo.steps.find(({ id }) => id === selection.stepId);
  if (!step) throw new Error('nothing selected');
  return step;
};

const rowsOf = (photo: PhotoDocument, id: string) => {
  const mask = maskNow(photo, id);
  if (!mask || mask === 'brightness') throw new Error('no mask');
  return maskRows(mask);
};

const kinds = (photo: PhotoDocument, id: string) =>
  rowsOf(photo, id).map(({ op, role, shape }) => {
    const kept = shape.kind === 'moved' ? shape.area.parts[0].shape : shape;
    const asked = kept.kind === 'pixels' ? kept.found?.kind : undefined;
    return role === 'edge' ? 'edge' : `${op} ${asked ?? shape.kind}`;
  });

describe('a selection made a mask', () => {
  it('is its parts, each found once by itself and kept with what was looked for', async () => {
    const photo = select(lit, { kind: 'sky' }, RECT);
    const at = window();
    const made = await done(photo, adjustHere(photo, at));
    const step = selected(made);
    expect(kinds(made, step.id)).toEqual(['add sky', 'add rect']);
    expect(at.masks).toHaveLength(1);
    // Nothing of a model runs for it, whatever changes under it.
    expect(runsModel(made, step)).toBe(false);
    expect(JSON.stringify(jobsOf(made))).not.toContain('found');
  });

  it('that is one thing found is one file, as it was', async () => {
    const photo = select(lit, { kind: 'subject' });
    const at = window();
    const made = await done(photo, adjustHere(photo, at));
    expect(at.masks).toHaveLength(1);
    expect(kinds(made, selected(made).id)).toEqual(['add subject']);
  });

  it('keeps its edge’s values, and what they came to', async () => {
    const subject = select(lit, { kind: 'subject' });
    const photo = after(
      subject,
      changeEdge(subject, { radius: 1, feather: 2 }, FRAME),
    );
    const at = window();
    const made = await done(photo, adjustHere(photo, at));
    const step = selected(made);
    expect(kinds(made, step.id)).toEqual(['add subject', 'edge']);
    // The pixels it came to are what is drawn.
    const [drawn] = jobsOf(made).at(-1)?.layers ?? [];
    expect(drawn.props.maskSelection).toMatchObject({
      parts: [{ op: 'add', shape: { kind: 'pixels', asset: 'mask-2' } }],
    });
    expect(at.masks).toHaveLength(2);
  });

  it('has a blur take it on a layer of its own', async () => {
    const { photo: blurred, id } = layered(lit, 'layer:blur', {
      onSelected: true,
    });
    const photo = select(blurred, { kind: 'sky' });
    const made = await done(photo, maskFlow(photo, [id], window().ports));
    const blur = made.steps.find((step) => step.id === id);
    const board = made.steps.find(
      ({ groupId, toolId }) =>
        toolId === 'layer:board' && groupId === blur?.groupId,
    );
    expect(blur?.groupId).toBeTruthy();
    expect(made.groups[blur?.groupId ?? '']).toMatchObject({ adjusts: true });
    expect(kinds(made, board?.id ?? '')).toEqual(['add sky']);
  });
});

describe('a part found for a mask', () => {
  const withSky = async () => {
    const photo = select(lit, { kind: 'sky' });
    const made = await done(photo, adjustHere(photo, window()));
    return { photo: made, id: selected(made).id };
  };

  it('looks at what is under the layer, not at what shows', async () => {
    const { photo, id } = await withSky();
    const at = window();
    const made = await done(
      photo,
      maskPartFlow(
        photo,
        {
          id,
          op: 'subtract',
          shape: { kind: 'people', person: 0, parts: ['person'] },
        },
        at.ports,
      ),
    );
    expect(kinds(made, id)).toEqual(['add sky', 'subtract people']);
    const under = photo.steps.findIndex((step) => step.id === id);
    expect(at.masks[0].under).toHaveLength(under);
    expect(at.masks[0].parts[0].shape).not.toHaveProperty('under');
    // Who it is is kept with it, so it is the same one when it is asked again.
    expect(rowsOf(made, id)[1].shape).toMatchObject({
      found: { person: 0, box: { x: 0.4 } },
    });
  });

  it('is of the photo under a text, and stays there as the text moves; what was hidden of it goes along', async () => {
    const { photo, id } = layered(lit, 'layer:text', {
      values: {
        position: 'free',
        placement: { x: 0.2, y: 0.2, width: 0.4, height: 0.2, rotation: 0 },
      },
    });
    const person = await done(
      photo,
      maskPartFlow(
        photo,
        {
          id,
          op: 'subtract',
          shape: { kind: 'people', person: null, parts: ['person'] },
        },
        window().ports,
      ),
    );
    const cut = await done(
      person,
      maskPartFlow(person, { id, op: 'subtract', shape: RECT }, window().ports),
    );
    const moved = after(
      cut,
      transformSteps(cut, [id], {
        from: { x: 0.2, y: 0.2, width: 0.4, height: 0.2 },
        to: { x: 0.3, y: 0.2, width: 0.4, height: 0.2 },
        size: FRAME,
      }),
    );
    const [who, hidden] = rowsOf(moved, id);
    expect(who.shape).toEqual(rowsOf(cut, id)[0].shape);
    expect(hidden.shape).toMatchObject({
      kind: 'rect',
      rect: { x: expect.closeTo(0.7) },
    });
  });

  it('is of a picture itself first, or of the photo under it when that is asked', async () => {
    const { photo, id } = layered(lit, 'layer:bitmap', {
      values: {
        asset: 'moon',
        placement: { x: 0.2, y: 0.2, width: 0.4, height: 0.4, rotation: 0 },
      },
    });
    const own = window();
    const first = await done(
      photo,
      maskPartFlow(
        photo,
        { id, op: 'add', shape: { kind: 'subject' } },
        own.ports,
      ),
    );
    expect(own.masks[0].parts[0].shape).toHaveProperty('jobs');
    expect(rowsOf(first, id)[0].shape).toMatchObject({ found: { from: id } });
    expect(rowsOf(first, id)[0].shape).not.toHaveProperty('stays');
    const second = await done(
      photo,
      maskPartFlow(
        photo,
        { id, op: 'subtract', shape: { kind: 'subject' }, lookIn: 'under' },
        window().ports,
      ),
    );
    expect(rowsOf(second, id)[0].shape).toMatchObject({
      found: { kind: 'subject' },
      stays: true,
    });
    expect(rowsOf(second, id)[0].shape).not.toHaveProperty('found.from');
  });

  it('that isn’t there changes nothing', async () => {
    const { photo, id } = await withSky();
    const none = window(() => true);
    expect(
      await maskPartFlow(
        photo,
        { id, op: 'add', shape: { kind: 'sky' } },
        none.ports,
      ),
    ).toEqual({ problem: 'empty' });
    // All but a thing that isn't there is everything: nothing was found either.
    const all: AreaShape = {
      kind: 'area',
      area: {
        parts: [{ op: 'add', shape: { kind: 'subject' } }],
        feather: 0,
        invert: true,
      },
    };
    const bare = window((job) => job.parts[0].shape.kind === 'subject');
    expect(
      await maskPartFlow(photo, { id, op: 'add', shape: all }, bare.ports),
    ).toEqual({ problem: 'empty' });
  });

  it('is found again only when it is asked, with other values too, in its own row', async () => {
    const { photo, id } = await withSky();
    const color = await done(
      photo,
      maskPartFlow(
        photo,
        {
          id,
          op: 'subtract',
          shape: {
            kind: 'color',
            x: 0.5,
            y: 0.5,
            tolerance: 30,
            contiguous: false,
          },
        },
        window().ports,
      ),
    );
    const [, row] = rowsOf(color, id);
    const wider = await done(
      color,
      refindFlow(color, { id, row, values: { tolerance: 60 } }, window().ports),
    );
    expect(kinds(wider, id)).toEqual(['add sky', 'subtract color']);
    expect(rowsOf(wider, id)[1].shape).toMatchObject({
      found: { tolerance: 60, color: '#336699' },
    });
    const again = window(() => true);
    expect(await refindFlow(color, { id, row }, again.ports)).toEqual({
      problem: 'empty',
    });
  });

  it('isn’t made of a photo whose picture under it changed meanwhile', async () => {
    const { photo, id } = await withSky();
    const flow = await maskPartFlow(
      photo,
      { id, op: 'add', shape: { kind: 'subject' } },
      window().ports,
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const darker = {
      ...photo,
      steps: photo.steps.map((step, index) =>
        index ? step : { ...step, values: { ...step.values, exposure: -60 } },
      ),
    };
    expect(flow.make(darker, [])).toBeNull();
    // What is over it is none of it.
    const own = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === id
          ? { ...step, values: { ...step.values, brightness: 20 } }
          : step,
      ),
    };
    expect(flow.make(own, [])).not.toBeNull();
  });
});

describe('an edge refined on a mask', () => {
  const values = (area: Area): FormValues => ({
    brightness: 20,
    mask: 'area',
    maskSelection: area,
    maskFeather: 0,
  });

  it('is kept as the pixels it came to, until what it was refined on is another', async () => {
    const photo = layered(lit, 'layer:adjust', {
      onSelected: true,
      values: values({
        parts: [
          {
            op: 'add',
            shape: {
              kind: 'area',
              area: {
                parts: [{ op: 'add', shape: { kind: 'pixels', asset: 'sky' } }],
                feather: 0,
                invert: false,
                modify: [
                  {
                    kind: 'edge',
                    specks: 0,
                    even: 0,
                    radius: 2,
                    contrast: 0,
                    move: 0,
                  },
                ],
              },
            },
          },
        ],
        feather: 0,
        invert: false,
      }),
    });
    const kept = await done(
      photo.photo,
      keepEdgesFlow(photo.photo, photo.id, window().ports),
    );
    const [drawn] = jobsOf(kept).at(-1)?.layers ?? [];
    expect(drawn.props.maskSelection).toMatchObject({
      parts: [{ shape: { kind: 'pixels', asset: 'mask-1' } }],
    });
    // Kept already: nothing more to draw.
    expect(await keepEdgesFlow(kept, photo.id, window().ports)).toEqual({
      problem: 'nothing',
    });
  });
});
