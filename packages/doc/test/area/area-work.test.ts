import type { Area, AreaJob, AreaShape, Rect } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type AreaMask,
  areaAsMade,
  areaJob,
  areaLooks,
  areaUses,
  changeEdge,
  clearArea,
  copySteps,
  eraseSelectedFlow,
  type Flow,
  fillAroundFlow,
  insertStep,
  isFlowProblem,
  layHereFlow,
  layMasked,
  marginOf,
  maskWithArea,
  type PhotoDocument,
  type Prepared,
  placeOfUse,
  placePicture,
  putLut,
  removeBackgroundFlow,
  runsModel,
  saveChannel,
  selectArea,
  sentStep,
  transformSteps,
  withMargin,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/*
 * What is done with a selection as edits: erased and filled, hidden of a
 * layer, kept alone, corrected there. The selection stays what it was.
 */

const FRAME = { width: 1000, height: 1000 };
const HERE: Rect = { x: 0.3, y: 0.3, width: 0.1, height: 0.1 };
const RECT: AreaShape = { kind: 'rect', rect: HERE };
const COLOR = {
  kind: 'color' as const,
  x: 0.35,
  y: 0.35,
  tolerance: 20,
  contiguous: true,
};

/** The window, counting what it is asked. */
function window({ share = 0.1, bounds = HERE } = {}) {
  const asked: string[] = [];
  const jobs: AreaJob[] = [];
  return {
    asked,
    jobs,
    frame: FRAME,
    combine: () => [],
    maskAsset: async (job: AreaJob) => {
      asked.push('mask');
      jobs.push(job);
      return { assetId: `mask-${asked.length}`, bounds };
    },
    areaShare: async (job: AreaJob) => {
      asked.push('share');
      jobs.push(job);
      return share;
    },
  };
}

const none = (photo: PhotoDocument): PhotoDocument => ({
  ...photo,
  selection: { kind: 'output' },
});
const select = (photo: PhotoDocument, shape: AreaShape = RECT) =>
  after(photo, selectArea(photo, shape));
/** A photo made brighter. */
const lit = after(
  EMPTY,
  insertStep(EMPTY, { toolId: 'layer:adjust', index: 0, others: [] }),
);
const usesOf = (photo: PhotoDocument, box: Rect = HERE) =>
  areaUses(photo, { box, frame: FRAME });
const kinds = (photo: PhotoDocument) =>
  photo.steps.map(({ toolId }) => toolId.replace('layer:', ''));
const stepOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error('no such step');
  return step;
};
async function ready<R>(flow: Promise<Flow<R>>): Promise<Prepared<R>> {
  const made = await flow;
  if (isFlowProblem(made)) throw new Error(made.problem);
  return made;
}
async function done(photo: PhotoDocument, flow: Promise<Flow<string>>) {
  const edit = (await ready(flow)).make(photo, []);
  return { photo: after(photo, edit), id: edit?.result ?? '', edit };
}
const erase = (photo: PhotoDocument, ports = window(), margin = 1) =>
  eraseSelectedFlow(
    photo,
    { fill: 'texture', margin, use: usesOf(photo).erase },
    ports,
  );
/** A picture from a file, 60% of the frame in its middle. */
function logo(photo: PhotoDocument) {
  const edit = placePicture(
    none(photo),
    {
      assetId: 'logo',
      picture: { width: 4000, height: 4000 },
      frame: FRAME,
      name: 'Logo',
    },
    [],
  );
  return { photo: after(none(photo), edit), id: edit?.result ?? '' };
}
/** What the selection looks at, as the worker takes it, whatever its steps are called. */
const looked = (photo: PhotoDocument) =>
  photo.area && Object.values(areaLooks(photo, photo.area).at);

describe('what is selected, taken from the photo', () => {
  it('is filled from around it, wider by the margin and softer only in that, at once for a shape', async () => {
    const photo = select(lit);
    const ports = window();
    const { photo: erased, id, edit } = await done(photo, erase(photo, ports));
    expect(ports.asked).toEqual([]);
    expect(kinds(erased)).toEqual(['inpaint', 'adjust']);
    const { values } = stepOf(erased, id);
    expect(values).toMatchObject({
      fill: 'texture',
      mask: 'area',
      maskFeather: 0,
      maskSelection: {
        parts: [
          { shape: { kind: 'area', area: { parts: [{ shape: RECT }] } } },
        ],
        modify: [{ kind: 'edge', move: 0.6, whole: true }],
      },
    });
    expect(marginOf(values)).toBeCloseTo(1);
    // Nothing else is picked, and the selection is the very same.
    expect(edit?.selection).toEqual(photo.selection);
    expect(erased.area).toEqual(photo.area);
    // The margin alone changes after; at none, what was selected and no more.
    const wider = withMargin(values, 2);
    expect(marginOf({ ...values, ...wider })).toBeCloseTo(2);
    const plain = withMargin(values, 0)?.maskSelection as Area;
    expect(plain.modify).toBeUndefined();
    expect(plain.feather).toBe(0);
    expect(marginOf({ ...values, maskSelection: plain })).toBe(0);
    // A fill's that isn't made of a selection has none.
    expect(marginOf({ mask: 'rect' })).toBeNull();
  });

  it('three times over, each over the one before, while the first is still drawn', async () => {
    let photo = select(lit);
    const flows = [await ready(erase(photo))];
    for (const x of [0.5, 0.7]) {
      photo = select(photo, { kind: 'rect', rect: { ...HERE, x } });
      flows.push(await ready(erase(photo)));
    }
    // All were pressed before any went in, and something else is selected by now.
    photo = select(photo, { kind: 'rect', rect: { ...HERE, y: 0.8 } });
    const ids: (string | undefined)[] = [];
    for (const flow of flows) {
      const edit = flow.make(photo, []);
      ids.push(edit?.result);
      photo = after(photo, edit);
    }
    expect(kinds(photo)).toEqual(['inpaint', 'inpaint', 'inpaint', 'adjust']);
    expect(photo.steps.slice(0, 3).map(({ id }) => id)).toEqual(ids);
    // Deselected meanwhile, it goes in all the same.
    const flow = await ready(erase(photo));
    const off = after(photo, clearArea(photo));
    expect(flow.make(off, [])?.result).toBeTruthy();
  });

  it('leaves a selection found in the picture what it was, though it went in under what that looks at', async () => {
    const { photo: titled } = layered(lit, 'layer:text', {
      values: { text: 'Hi', position: 'free' },
    });
    const picked = select(none(titled), COLOR);
    const saved = after(picked, saveChannel(picked, { name: 'Wall' }));
    const before = looked(saved);
    const ports = window();
    const erased = await done(saved, erase(saved, ports));
    expect(ports.asked).toEqual(['mask']);
    expect(looked(erased.photo)).toEqual(before);
    const channel = erased.photo.channels?.[0].area as Area;
    expect(Object.values(areaLooks(erased.photo, channel).at)).toEqual(before);
    // Pressed again, it is the selection it was; what it doesn't see is no part of that.
    expect(erased.photo.area).not.toEqual(saved.area);
    expect(areaAsMade(erased.photo.area as Area)).toEqual(saved.area);
    // Corrected there, and its background gone: still the same.
    let photo = erased.photo;
    photo = (
      await done(
        photo,
        layHereFlow(
          photo,
          { toolId: 'layer:adjust', use: usesOf(photo).adjust },
          ports,
        ),
      )
    ).photo;
    expect(looked(photo)).toEqual(before);
    photo = (
      await done(
        photo,
        removeBackgroundFlow(photo, usesOf(photo).background, ports),
      )
    ).photo;
    expect(kinds(photo).filter((kind) => kind === 'cutout')).toHaveLength(1);
    expect(looked(photo)).toEqual(before);
  });

  it('pressed while another goes in: neither is dropped; one whose picture changed is, and says so', async () => {
    const { photo: titled, id: title } = layered(lit, 'layer:text', {
      values: { text: 'Hi', position: 'free' },
    });
    const first = select(none(titled), COLOR);
    const one = await ready(erase(first));
    const second = select(first, { ...COLOR, x: 0.7 });
    const two = await ready(erase(second));
    const gone = after(second, one.make(second, []));
    expect(two.still?.(gone)).toBe(true);
    expect(two.make(gone, [])).not.toBeNull();
    const recolored: PhotoDocument = {
      ...second,
      steps: second.steps.map((step) =>
        step.id === title
          ? { ...step, values: { ...step.values, color: '#ff0000' } }
          : step,
      ),
    };
    expect(two.still?.(recolored)).toBe(false);
    expect(two.make(recolored, [])).toBeNull();
  });

  it('asks how much of the picture it is only where the box round it is over half', async () => {
    const wide = select(lit, {
      kind: 'rect',
      rect: { x: 0, y: 0, width: 0.8, height: 0.8 },
    });
    const box = { x: 0, y: 0, width: 0.8, height: 0.8 };
    const by = {
      fill: 'texture',
      margin: 1,
      use: usesOf(wide, box).erase,
    } as const;
    const most = window({ share: 0.64 });
    expect(await fillAroundFlow(wide, by, most)).toEqual({
      problem: 'too-wide',
      assets: [],
    });
    expect(most.asked).toEqual(['share']);
    // With the margin, as it would be filled.
    expect(most.jobs[0].modify).toHaveLength(1);
    // A thin outline round much of the picture is not much of it.
    const thin = window({ share: 0.2 });
    expect(isFlowProblem(await fillAroundFlow(wide, by, thin))).toBe(false);
    // Drawn for it, let go of.
    const sky = select(lit, { kind: 'sky' });
    expect(
      await fillAroundFlow(
        sky,
        by,
        window({ share: 0.7, bounds: { x: 0, y: 0, width: 1, height: 0.7 } }),
      ),
    ).toEqual({ problem: 'too-wide', assets: ['mask-1'] });
  });

  it('needs something selected, on the picture', async () => {
    const by = { fill: 'texture', margin: 1, use: usesOf(lit).erase } as const;
    expect(await fillAroundFlow(lit, by, window())).toEqual({
      problem: 'nothing',
    });
    const off = select(lit, { kind: 'rect', rect: { ...HERE, x: 2 } });
    expect(await fillAroundFlow(off, by, window())).toEqual({
      problem: 'nothing',
    });
  });
});

describe('what is selected, hidden of a layer', () => {
  it('is its mask: none before, then one more taken from it, and the layer’s pixels stay', async () => {
    const { photo, id } = logo(lit);
    const marked = select(photo);
    const first = await done(marked, erase(marked));
    const pixels = stepOf(first.photo, id).values;
    expect(first.photo.steps).toHaveLength(marked.steps.length);
    expect(pixels.asset).toBe('logo');
    expect(pixels.placement).toEqual(stepOf(photo, id).values.placement);
    expect(pixels).toMatchObject({
      mask: 'area',
      maskSelection: {
        shown: true,
        invert: false,
        parts: [{ op: 'subtract', shape: { kind: 'rect', rect: HERE } }],
      },
    });
    const again = select(first.photo, {
      kind: 'rect',
      rect: { ...HERE, x: 0.5 },
    });
    const { photo: twice } = await done(again, erase(again));
    const mask = stepOf(twice, id).values.maskSelection as Area;
    expect(mask.parts.map(({ op }) => op)).toEqual(['subtract', 'subtract']);
    const third = select(twice, { kind: 'rect', rect: { ...HERE, y: 0.5 } });
    const { photo: thrice } = await done(third, erase(third));
    expect(
      (stepOf(thrice, id).values.maskSelection as Area).parts.map(
        ({ op }) => op,
      ),
    ).toEqual(['subtract', 'subtract', 'subtract']);
  });

  it('is taken from any mask it has, as that mask was; one of a brightness is left, and why', async () => {
    const { photo, id } = logo(lit);
    const strokes = [
      { erase: false, size: 40, soft: 0, points: [0.35, 0.35, 0.6, 0.35] },
    ];
    const masks: [object, object][] = [
      [
        { mask: 'brush', maskStrokes: strokes, maskFeather: 3 },
        {
          feather: 3,
          parts: [{ shape: { kind: 'paint', strokes: [{ size: 40 }] } }],
        },
      ],
      [
        // Inverted, it is all but the subject: what is taken from that is added to it.
        { mask: 'subject', maskFeather: 0, maskInvert: true },
        { parts: [{ shape: { kind: 'subject' } }] },
      ],
      [
        { mask: 'pixels', maskImage: 'made', maskFeather: 0 },
        { parts: [{ shape: { kind: 'pixels', asset: 'made' } }] },
      ],
    ];
    for (const [values, was] of masks) {
      const masked: PhotoDocument = {
        ...photo,
        steps: photo.steps.map((step) =>
          step.id === id
            ? { ...step, values: { ...step.values, ...values } }
            : step,
        ),
      };
      const marked = select(masked);
      const { photo: made } = await done(marked, erase(marked));
      const mask = stepOf(made, id).values.maskSelection as Area;
      const [kept, taken] = mask.parts;
      const inner =
        kept.shape.kind === 'area'
          ? kept.shape.area
          : { ...mask, parts: [kept] };
      expect(inner).toMatchObject(was);
      const { maskInvert } = stepOf(made, id).values;
      expect(taken).toMatchObject({ op: maskInvert ? 'add' : 'subtract' });
    }
    const light: PhotoDocument = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === id
          ? {
              ...step,
              values: {
                ...step.values,
                mask: 'layer',
                maskLayer: 'other',
                maskLuminance: true,
              },
            }
          : step,
      ),
    };
    expect(await erase(select(light))).toEqual({ problem: 'masked' });
  });

  it('goes with the layer when it is moved, sized or turned: a shape, or pixels drawn of it', async () => {
    const { photo, id } = logo(lit);
    const to = { x: 0.5, y: 0.5, width: 0.3, height: 0.3 };
    const from = { x: 0.2, y: 0.2, width: 0.6, height: 0.6 };
    for (const shape of [RECT, COLOR]) {
      const marked = select(photo, shape);
      const { photo: erased } = await done(marked, erase(marked));
      const moved = after(
        erased,
        transformSteps(erased, [id], { from, to, size: FRAME }),
      );
      const mask = stepOf(moved, id).values.maskSelection as Area;
      expect(mask.shown).toBe(true);
      const [{ shape: now }] = mask.parts;
      // Its corner was a sixth of the way in; it still is.
      const at =
        now.kind === 'moved'
          ? [
              now.matrix[0] * HERE.x + now.matrix[4],
              now.matrix[3] * HERE.y + now.matrix[5],
            ]
          : now.kind === 'rect'
            ? [now.rect.x, now.rect.y]
            : [];
      expect(at[0]).toBeCloseTo(0.55);
      expect(at[1]).toBeCloseTo(0.55);
    }
  });

  it('a pixel mask made before goes with its layer too', () => {
    const { photo, id } = logo(lit);
    const mask: AreaMask = { kind: 'pixels', assetId: 'made', bounds: HERE };
    const masked = after(photo, maskWithArea(photo, { ids: [id], mask }));
    const moved = after(
      masked,
      transformSteps(masked, [id], {
        from: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
        to: { x: 0.3, y: 0.2, width: 0.6, height: 0.6 },
        size: FRAME,
      }),
    );
    expect(stepOf(moved, id).values).toMatchObject({
      mask: 'area',
      maskSelection: {
        parts: [
          {
            shape: {
              kind: 'moved',
              area: { parts: [{ shape: { asset: 'made', bounds: HERE } }] },
            },
          },
        ],
      },
    });
  });

  it('only what is selected of it kept: its background gone', async () => {
    const { photo, id } = logo(EMPTY);
    const marked = select(photo);
    const { background } = usesOf(marked);
    const { photo: made } = await done(
      marked,
      removeBackgroundFlow(marked, background, window()),
    );
    expect(stepOf(made, id).values).toMatchObject({
      mask: 'rect',
      maskArea: HERE,
      maskInvert: false,
    });
    const { photo: again } = await done(
      made,
      removeBackgroundFlow(made, usesOf(made).background, window()),
    );
    expect(
      (stepOf(again, id).values.maskSelection as Area).parts.map(
        ({ op }) => op,
      ),
    ).toEqual(['add', 'intersect']);
  });
});

describe('the photo’s background, taken away', () => {
  it('is its cutout with the selection kept: one, whatever was cut out before, and nobody else’s', async () => {
    const photo = after(
      select(lit),
      changeEdge(select(lit), { radius: 1, decontaminate: 40 }, FRAME),
    );
    const { photo: made, id } = await done(
      photo,
      removeBackgroundFlow(photo, usesOf(photo).background, window()),
    );
    expect(kinds(made)).toEqual(['adjust', 'cutout']);
    const step = stepOf(made, id);
    expect(step.values).toMatchObject({
      background: 'transparent',
      fringe: 40,
      keep: {
        parts: [
          {
            shape: {
              kind: 'area',
              // What is selected and what was refined of it, with what it came to.
              area: {
                parts: [{ shape: { kind: 'rect', rect: HERE } }],
                modify: [{ kind: 'edge', radius: 1 }],
              },
              drawn: { shape: { kind: 'pixels', asset: 'mask-1' } },
            },
          },
        ],
      },
    });
    expect(made.selection).toEqual(photo.selection);
    // On another photo it would be this one's outline.
    expect(sentStep(made, step)).toBeNull();
    expect(kinds(after(EMPTY, copySteps(made, 'a', EMPTY)))).toEqual([
      'adjust',
    ]);
    expect(kinds(after(EMPTY, copySteps(made, 'a')))).toEqual([
      'adjust',
      'cutout',
    ]);

    const cut = after(
      none(lit),
      insertStep(none(lit), {
        toolId: 'layer:cutout',
        index: 1,
        values: { background: 'color', color: '#ff0000' },
        others: [],
      }),
    );
    const marked = select(none(cut));
    const again = await done(
      marked,
      removeBackgroundFlow(marked, usesOf(marked).background, window()),
    );
    expect(kinds(again.photo)).toEqual(['adjust', 'cutout']);
    expect(stepOf(again.photo, again.id).values).toMatchObject({
      background: 'transparent',
      keep: { parts: [{}] },
    });
    // A model runs for it no more.
    expect(runsModel(marked, marked.steps[1])).toBe(true);
    expect(runsModel(again.photo, again.photo.steps[1])).toBe(false);
  });
});

describe('a correction of what is selected alone', () => {
  it('is masked by it, over the photo’s own values, none of which it is', async () => {
    const photo = select(layered(lit, 'layer:text').photo);
    const { photo: made, id } = await done(
      photo,
      layHereFlow(
        photo,
        {
          toolId: 'layer:adjust',
          use: areaUses(none(photo), { box: HERE, frame: FRAME }).adjust,
        },
        window(),
      ),
    );
    expect(kinds(made)).toEqual(['adjust', 'adjust', 'board', 'text']);
    expect(made.steps[1].id).toBe(id);
    expect(made.steps[1].values).toMatchObject({
      mask: 'rect',
      maskArea: HERE,
    });
    expect(made.selection).toEqual({ kind: 'step', stepId: id });
  });

  it('by a layer with no mask of its own goes on an adjustment layer that has it', () => {
    const mask: AreaMask = {
      kind: 'rect',
      rect: HERE,
      feather: 0,
      invert: false,
    };
    const edit = layMasked(
      lit,
      { toolId: 'layer:blur', values: { method: 'gaussian' }, mask, index: 1 },
      [],
    );
    const made = after(lit, edit);
    expect(kinds(made)).toEqual(['adjust', 'board', 'blur']);
    const [, own, blur] = made.steps;
    expect(own.values).toMatchObject({ mask: 'rect' });
    expect(blur.groupId).toBe(own.groupId);
    expect(made.groups[own.groupId ?? '']).toMatchObject({ adjusts: true });
    expect(made.selection).toEqual({ kind: 'step', stepId: blur.id });
    expect(edit?.result).toBe(blur.id);
  });
});

describe('a LUT picked for what is selected', () => {
  it('goes where a correction of it would, masked by it, however the photo changed meanwhile', () => {
    const photo = select(none(lit));
    const { adjust } = areaUses(photo, {
      box: HERE,
      frame: FRAME,
      aim: 'auto',
      blank: false,
    });
    const mask: AreaMask = { kind: 'pixels', assetId: 'mask-1' };
    const placeOf = placeOfUse(photo, adjust);
    const later = layered(photo, 'layer:text').photo;
    const index = placeOf(later);
    expect(index).not.toBeNull();
    const done = after(
      later,
      putLut(
        later,
        { name: 'Warm', asset: 'lut-1' },
        { index: index as number, laid: true, mask },
      ),
    );
    const at = done.steps.findIndex(({ toolId }) => toolId === 'layer:lut');
    // Over the photo's own values, under the text laid since.
    expect(at).toBe(index);
    expect(done.steps[at].values).toMatchObject({
      mask: 'pixels',
      maskImage: 'mask-1',
    });
    expect(done.steps.at(-1)?.toolId).toBe('layer:text');
  });
});

it('the worker draws a wider fill as the selection is drawn: its shapes, then their edge', () => {
  const photo = select(lit);
  const job = areaJob(
    photo,
    withMargin(
      {
        mask: 'area',
        maskSelection: {
          parts: [{ op: 'add', shape: { kind: 'area', area: photo.area } }],
          feather: 0,
          invert: false,
        },
      },
      1,
    )?.maskSelection as Area,
  );
  expect(job?.parts[0].shape.kind).toBe('area');
  expect(job?.modify?.[0]).toMatchObject({ kind: 'edge', move: 0.6 });
});
