import type {
  AnswerJob,
  Area,
  AreaAnswer,
  AreaJob,
  AreaModify,
  AreaShape,
  FormValues,
  Rect,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type AreaUses,
  areaUses,
  askedOfShort,
  autoEdgeOf,
  changeEdge,
  changeMask,
  clearEdge,
  coverMaskFlow,
  cutoutName,
  cutoutStart,
  type EdgeNow,
  edgeNow,
  type Flow,
  insertStep,
  isFlowProblem,
  isMaskShort,
  jobsOf,
  keepEdgesFlow,
  layHereFlow,
  type MaskNow,
  type MaskRow,
  maskEdit,
  maskFlow,
  maskNow,
  maskPartFlow,
  maskRows,
  type PhotoDocument,
  refindFlow,
  refineDoc,
  refineMask,
  runsModel,
  type Step,
  selectArea,
  selectMask,
  settleOn,
  transformSteps,
  updateStepValues,
  withStroke,
} from '../../src';
import { isDrawn } from '../../src/area/area-drawn';
import { withDrawn } from '../../src/mask/mask-parts';
import { after, EMPTY, layered } from '../fixtures';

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

describe('a cutout its model made', () => {
  const cut = (values: FormValues = {}) =>
    layered(lit, 'layer:cutout', { values });

  it('goes on from what it cuts by, its own edge with it, found as the layer keeps it', async () => {
    const { photo, id } = cut({ refine: 2, edge: 80, defringe: 3 });
    const at = window();
    const start = await cutoutStart(photo, id, at.ports);
    expect(at.masks[0].parts).toEqual([
      {
        op: 'add',
        shape: expect.objectContaining({
          kind: 'subject',
          cut: { step: id, refine: 2, edge: 80 },
        }),
      },
    ]);
    const stroke = { size: 5, points: [0.1, 0.1], hide: false };
    const made = after(
      photo,
      changeMask(photo, id, (mask) => withStroke(mask, stroke), 'Paint mask', {
        start,
      }),
    );
    const step = made.steps.find((each) => each.id === id);
    expect(step?.values).toMatchObject({
      mask: 'none',
      fringe: 100,
      edge: 80,
      defringe: 3,
    });
    expect(kinds(made, id)).toEqual(['add subject', 'add paint']);
    // Kept by hand from now on: there is nothing to start from.
    expect(cutoutName(made, id)).toBeNull();
  });

  it('is changed only with what it starts from, and that is of its values as they were', () => {
    const { photo, id } = cut();
    const paint = (mask: MaskNow) =>
      withStroke(mask, { size: 5, points: [0.1, 0.1], hide: true });
    expect(changeMask(photo, id, paint, 'Paint mask')).toBeNull();
    const other = cut({ edge: 20 });
    expect(cutoutName(photo, id)).not.toBe(cutoutName(other.photo, other.id));
  });

  it('takes a part found after it, both baked together', async () => {
    const { photo, id } = cut();
    const at = window();
    const made = await done(
      photo,
      maskPartFlow(
        photo,
        { id, op: 'subtract', shape: { kind: 'sky' } },
        at.ports,
      ),
    );
    expect(at.masks).toHaveLength(2);
    expect(kinds(made, id)).toEqual(['add subject', 'subtract sky']);
  });
});

describe('a blur, that has no mask of its own', () => {
  it('goes on a layer of its own with its first part, looked for under it', async () => {
    const { photo, id } = layered(lit, 'layer:blur');
    const at = window();
    const made = await done(
      photo,
      maskPartFlow(photo, { id, op: 'add', shape: { kind: 'sky' } }, at.ports),
    );
    const blur = made.steps.find((step) => step.id === id);
    expect(made.groups[blur?.groupId ?? '']).toMatchObject({ adjusts: true });
    expect(kinds(made, blur?.groupId ?? '')).toEqual(['add sky']);
    expect(at.masks[0].under.map((job) => job.id)).toEqual(
      lit.steps.map((step) => step.id),
    );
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

describe('a mask on a photo that shows more than it was found on', () => {
  const crop = (photo: PhotoDocument, area: Rect) => {
    const step = photo.steps.find(({ toolId }) => toolId === 'layer:crop');
    const edit = step
      ? updateStepValues(photo, step.id, { area })
      : insertStep(photo, {
          toolId: 'layer:crop',
          index: 0,
          values: { area } as never,
          others: [],
        });
    if (!edit) throw new Error('no crop');
    return settleOn(photo, edit, FRAME);
  };
  const PART = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
  const WHOLE = { x: 0, y: 0, width: 1, height: 1 };

  it('is found where the crop was let out, alone; its edge after it', async () => {
    const [{ id }] = lit.steps;
    let photo = crop(lit, PART);
    const part = { id, op: 'replace' as const, lookIn: 'under' as const };
    photo = await done(
      photo,
      maskPartFlow(photo, { ...part, shape: { kind: 'sky' } }, window().ports),
    );
    photo = after(
      photo,
      refineMask(photo, { id }, (now) => changeEdge(now, { radius: 1 })),
    );
    photo = await done(photo, keepEdgesFlow(photo, id, window().ports));
    // Cropped closer, all of it is there.
    expect(isMaskShort(crop(photo, { ...PART, width: 0.2 }), id)).toBe(false);

    const wide = crop(photo, WHOLE);
    expect(isMaskShort(wide, id)).toBe(true);
    expect(askedOfShort(wide, id)).toEqual([{ kind: 'sky' }]);
    const { masks, ports } = window();
    const all = await done(wide, coverMaskFlow(wide, id, ports));
    expect(masks).toHaveLength(2);
    for (const job of masks) {
      expect(job.parts.map(({ op }) => op)).toEqual(['add', 'subtract', 'add']);
    }
    expect(isMaskShort(all, id)).toBe(false);
    const rows = maskRows(maskNow(all, id) as MaskNow);
    expect(rows.map(({ role }) => role)).toEqual(['part', 'edge']);
    expect(rows[0].shape).toMatchObject({
      kind: 'pixels',
      found: { kind: 'sky' },
    });
    const edge = rows[1].shape as Extract<AreaShape, { kind: 'area' }>;
    expect(isDrawn(edge)).toBe(true);
    expect(await coverMaskFlow(all, id, window().ports)).toEqual({
      problem: 'nothing',
    });
  });
});

describe('a mask worked on as a selection', () => {
  const HAIR = { radius: 1.5, contrast: 10 };
  const paintOn = (photo: PhotoDocument, id: string) => {
    const mask = maskNow(photo, id);
    if (!mask || mask === 'brightness') throw new Error('no mask');
    const painted = withStroke(mask, {
      size: 10,
      points: [0.5, 0.5, 0.6, 0.5],
      hide: true,
    });
    return after(photo, painted && maskEdit(photo, painted, 'Paint mask'));
  };
  const refined = (
    photo: PhotoDocument,
    id: string,
    values: Partial<EdgeNow>,
    picked?: MaskRow,
  ) =>
    after(
      photo,
      refineMask(photo, { id, picked }, (doc) =>
        changeEdge(doc, values, FRAME),
      ),
    );

  it('is refined as the selection it was made of is, by itself as far too', async () => {
    const photo = select(lit, { kind: 'sky' });
    const area = photo.area as Area;
    const made = await done(photo, adjustHere(photo, window()));
    const { id } = selected(made);
    const doc = refineDoc(made, id);
    if (!doc?.area) throw new Error('nothing to refine');
    expect(autoEdgeOf(doc.area, FRAME)).toEqual(autoEdgeOf(area, FRAME));
    const now = refined(made, id, HAIR);
    expect(kinds(now, id)).toEqual(['add sky', 'edge']);
    const edge = refineDoc(now, id)?.area;
    expect(edge && edgeNow(edge)).toMatchObject(HAIR);
    // Looked at on what the layer is on, not on what it makes of it.
    expect(refineDoc(now, id)?.below).toBe(id);
  });

  it('has a row for it, changed again alone under what was painted since', async () => {
    const photo = select(lit, { kind: 'sky' });
    const made = await done(photo, adjustHere(photo, window()));
    const { id } = selected(made);
    const painted = paintOn(refined(made, id, HAIR), id);
    expect(kinds(painted, id)).toEqual(['add sky', 'edge', 'add paint']);
    const row = rowsOf(painted, id)[1];
    const again = refined(painted, id, { radius: 3 }, row);
    expect(kinds(again, id)).toEqual(['add sky', 'edge', 'add paint']);
    expect(rowsOf(again, id)[2]).toEqual(rowsOf(painted, id)[2]);
    // With no row picked, all of it by now is refined: one row more.
    const more = refined(painted, id, { radius: 3 });
    expect(kinds(more, id)).toEqual(['add sky', 'edge', 'add paint', 'edge']);
    // Nothing left of what was refined: as it was before.
    const none = after(
      again,
      refineMask(again, { id, picked: row }, (doc) => clearEdge(doc)),
    );
    expect(kinds(none, id)).toEqual(['add sky', 'add paint']);
  });

  it('is found again in the picture a layer is, and the color it loses is the layer’s', () => {
    const { photo, id } = layered(lit, 'layer:image', {
      values: { mask: 'rect' },
    });
    const now = refined(photo, id, { radius: 1, decontaminate: 60 });
    const step = now.steps.find((each) => each.id === id);
    expect(step?.values.maskDecontaminate).toBe(60);
    expect(JSON.stringify(step?.values.maskSelection)).toContain(
      `"from":"${id}"`,
    );
    const area = refineDoc(now, id)?.area;
    expect(area && edgeNow(area).decontaminate).toBe(60);
  });

  it('moves out what shows of an inverted one too', () => {
    const { photo, id } = layered(lit, 'layer:adjust', {
      values: { mask: 'rect', maskInvert: true },
    });
    const now = refined(photo, id, { move: 1 });
    const area = refineDoc(now, id)?.area;
    expect(area?.invert).toBe(true);
    expect(area && edgeNow(area).move).toBe(1);
  });

  it('is selected as it shows', () => {
    const { photo, id } = layered(lit, 'layer:adjust', {
      values: { mask: 'rect', maskFeather: 4, maskInvert: true },
    });
    const now = after(photo, selectMask(photo, id));
    expect(now.area).toMatchObject({ invert: true });
    expect(now.steps).toEqual(photo.steps);
    const bare = layered(lit, 'layer:adjust');
    expect(selectMask(bare.photo, bare.id)).toBeNull();
  });

  it('goes on looking at what is under its layer once it is selected, with the pixels its edge came to', () => {
    const under = layered(lit, 'layer:adjust', { values: { exposure: 1 } });
    const { photo, id } = layered(under.photo, 'layer:adjust', {
      values: {
        mask: 'area',
        maskSelection: {
          parts: [
            {
              op: 'add',
              shape: withDrawn(
                {
                  parts: [{ op: 'add', shape: { kind: 'pixels', asset: 'a' } }],
                  feather: 0,
                  invert: false,
                  modify: [{ kind: 'edge', radius: 2 } as AreaModify],
                },
                { kind: 'pixels', asset: 'drawn' },
              ),
            },
          ],
        },
      },
    });
    const now = after(photo, selectMask(photo, id));
    const [part] = now.area?.parts ?? [];
    if (part?.shape.kind !== 'area') throw new Error('not kept whole');
    // Not at the layer itself, nor at what comes over it.
    expect(part.shape.area.modify).toMatchObject([{ upTo: under.id }]);
    expect(isDrawn(part.shape)).toBe(true);
  });
});
