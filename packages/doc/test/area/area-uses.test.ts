import type { Rect, Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type AreaAim,
  addLayer,
  areaBox,
  areaUses,
  featherArea,
  fillFlow,
  insertStep,
  invertArea,
  isFlowProblem,
  maskWithArea,
  modifyArea,
  type PhotoDocument,
  placePicture,
  selectArea,
  settle,
  shownBox,
  type UseOn,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/*
 * What is done with a selection, on what and where, told before anything is
 * pressed: from the document and the box round the selection alone.
 */

const FRAME = { width: 1000, height: 1000 };
const HERE: Rect = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
const AWAY: Rect = { x: 0.7, y: 0.7, width: 0.2, height: 0.2 };

/** The same box, but for how numbers are added. */
const near = (a: Rect | null | undefined, b: Rect) =>
  !!a &&
  (['x', 'y', 'width', 'height'] as const).every(
    (key) => Math.abs(a[key] - b[key]) < 1e-9,
  );
const stepOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error('no such step');
  return step;
};
const toolsOf = (photo: PhotoDocument, to: number) =>
  photo.steps.slice(0, to).map(({ toolId }) => toolId.replace('layer:', ''));

const usesOf = (
  photo: PhotoDocument,
  box: Rect | null = HERE,
  aim: AreaAim = 'auto',
  blank = false,
) => areaUses(photo, { box, frame: FRAME, aim, blank });
/** One use in a word or two: what it is on, by what name. */
const said = ({ on, name, held }: UseOn) =>
  [on, name, held].filter(Boolean).join(' ');

/** A photo with its brightness set. */
const lit = after(
  EMPTY,
  insertStep(EMPTY, { toolId: 'layer:adjust', index: 0, others: [] }),
);
const none = (photo: PhotoDocument): PhotoDocument => ({
  ...photo,
  selection: { kind: 'output' },
});
const placedAt = (box: Rect) => ({ ...box, rotation: 0 });
/** Words over part of what is selected. */
const title = (
  photo: PhotoDocument,
  box: Rect = { ...HERE, y: 0.2, width: 0.5 },
) =>
  layered(photo, 'layer:shape', {
    name: 'Title',
    values: { placement: placedAt(box), fill: '#ffffff', shape: 'ellipse' },
  });
/** A picture placed from a file, 60% of the frame in its middle. */
const logo = (photo: PhotoDocument) => {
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
};
const ON_LOGO: Rect = { x: 0.3, y: 0.3, width: 0.1, height: 0.1 };
/** A retouching step put in over all there is, and picked. */
const retouched = (photo: PhotoDocument, name = 'layer:inpaint') => {
  const edit = insertStep(none(photo), {
    toolId: name,
    index: photo.steps.length,
    others: [],
  });
  return after(none(photo), edit);
};

describe('the box round a selection', () => {
  const box = (photo: PhotoDocument) =>
    photo.area && areaBox(photo.area, FRAME);
  const marked = after(EMPTY, selectArea(EMPTY, { kind: 'rect', rect: HERE }));

  it('is told from its shapes: moved out, and faded as far as it shows', () => {
    expect(near(box(marked), HERE)).toBe(true);
    const wider = after(
      marked,
      modifyArea(marked, { kind: 'expand', amount: 5 }),
    );
    expect(box(wider)?.x).toBeCloseTo(0.05);
    expect(box(wider)?.width).toBeCloseTo(0.3);
    const soft = after(marked, featherArea(marked, 2, FRAME));
    const { x = 1, width = 0 } = box(soft) ?? {};
    expect(x).toBeLessThan(0.08);
    expect(x).toBeGreaterThan(0.07);
    expect(width).toBeGreaterThan(0.24);
  });

  it('is of all the shapes added, met where they are met; all of it inverted; none off the picture', () => {
    const two = after(
      marked,
      selectArea(marked, { kind: 'rect', rect: AWAY }, 'add'),
    );
    const whole = box(two);
    expect(whole?.x).toBeCloseTo(0.1);
    expect((whole?.x ?? 0) + (whole?.width ?? 0)).toBeCloseTo(0.9);
    const met = after(
      two,
      selectArea(
        two,
        { kind: 'rect', rect: { x: 0, y: 0, width: 0.2, height: 0.2 } },
        'intersect',
      ),
    );
    expect(box(met)?.width).toBeCloseTo(0.1);
    expect(box(after(marked, invertArea(marked)))).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
    const off = after(
      EMPTY,
      selectArea(EMPTY, {
        kind: 'rect',
        rect: { x: 1.2, y: 0, width: 0.2, height: 0.2 },
      }),
    );
    expect(box(off)).toBeNull();
  });

  it('is not told for one found in the picture: only its drawing says', () => {
    const sky = after(EMPTY, selectArea(EMPTY, { kind: 'sky' }));
    expect(box(sky)).toBeUndefined();
  });
});

describe('the box round what shows of a layer', () => {
  it('is where it is, through its mask and that of the layer it is on', async () => {
    const { photo, id } = logo(EMPTY);
    expect(shownBox(photo, stepOf(photo, id), FRAME)?.width).toBeCloseTo(0.6);
    const masked = after(
      photo,
      maskWithArea(photo, {
        ids: [stepOf(photo, id).groupId ?? ''],
        mask: { kind: 'pixels', assetId: 'mask', bounds: ON_LOGO },
      }),
    );
    expect(near(shownBox(masked, stepOf(masked, id), FRAME), ON_LOGO)).toBe(
      true,
    );
  });

  it('is of its strokes for paint, all of the picture for a fill or a mask that says nothing', () => {
    const strokes: Stroke[] = [
      { erase: false, size: 10, soft: 0, points: [0.5, 0.5, 0.6, 0.5] },
    ];
    const paint = layered(EMPTY, 'layer:paint', { values: { strokes } });
    const box = shownBox(paint.photo, stepOf(paint.photo, paint.id), FRAME);
    expect(box?.x).toBeCloseTo(0.45);
    expect(box?.width).toBeCloseTo(0.2);
    expect(box?.height).toBeCloseTo(0.1);
    const fill = layered(EMPTY, 'layer:fill', {
      values: { mask: 'pixels', maskImage: 'before' },
    });
    expect(
      shownBox(fill.photo, stepOf(fill.photo, fill.id), FRAME)?.width,
    ).toBe(1);
  });
});

describe('what each use is on, and where it goes', () => {
  it('nothing laid is selected: the photo, erased under its values, corrected over them', () => {
    const uses = usesOf(lit);
    expect(uses.layer).toBeNull();
    expect(said(uses.erase)).toBe('photo');
    expect(uses.erase.index).toBe(0);
    expect(said(uses.fill)).toBe('photo');
    expect(said(uses.background)).toBe('photo');
    expect(said(uses.adjust)).toBe('photo');
    expect(uses.adjust.index).toBe(1);
  });

  it('erased again: over what was erased before, so a place erased twice changes', () => {
    const once = after(
      none(lit),
      insertStep(none(lit), { toolId: 'layer:inpaint', index: 0, others: [] }),
    );
    const uses = usesOf(none(once));
    expect(uses.erase.index).toBe(1);
    expect(toolsOf(once, 2)).toEqual(['inpaint', 'adjust']);
    // Whichever of the two is selected.
    expect(usesOf(once).erase).toMatchObject({ on: 'photo', index: 1 });
    expect(usesOf(once).adjust).toMatchObject({ on: 'photo', index: 2 });
  });

  it('a title the selection is on: hidden of it, the correction and the background the photo’s', () => {
    const { photo } = title(lit);
    const uses = usesOf(photo);
    expect(uses.layer?.name).toBe('Title');
    expect(said(uses.erase)).toBe('layer Title');
    expect(uses.erase.maskId).toBeTruthy();
    expect(said(uses.adjust)).toBe('photo');
    expect(uses.adjust.index).toBe(1);
    expect(said(uses.background)).toBe('photo');
    // Filled again from around it, it is over the title.
    expect(said(uses.fill)).toBe('layer Title');
    expect(uses.fill.index).toBe(photo.steps.length);
  });

  it('a title it is not on, or an adjustment: the photo', () => {
    const { photo } = title(lit, AWAY);
    expect(said(usesOf(photo).erase)).toBe('photo');
    expect(said(usesOf(photo).adjust)).toBe('photo');
    const curve = after(
      none(photo),
      insertStep(none(photo), {
        toolId: 'layer:curve',
        index: photo.steps.length,
        others: [],
      }),
    );
    const uses = usesOf(curve);
    expect(uses.layer).toBeNull();
    expect(said(uses.erase)).toBe('photo');
    // Laid over the title, so it changes it too, and says so.
    expect(said(uses.adjust)).toBe('shown Curves');
    expect(uses.adjust.index).toBe(curve.steps.length);
    // The photo asked for: under the title.
    expect(said(usesOf(curve, HERE, 'photo').adjust)).toBe('photo');
    expect(usesOf(curve, HERE, 'photo').adjust.index).toBe(1);
  });

  it('a picture: hidden of it, corrected over it, its own background', () => {
    const { photo, id } = logo(title(lit, AWAY).photo);
    const uses = usesOf(photo, ON_LOGO);
    expect(said(uses.erase)).toBe('layer Logo');
    expect(said(uses.background)).toBe('layer Logo');
    expect(uses.background.maskId).toBe(id);
    expect(said(uses.adjust)).toBe('layer Logo');
    expect(uses.adjust.index).toBe(photo.steps.length);
    // Off it, the photo.
    expect(said(usesOf(photo, { ...HERE, x: 0, y: 0 }).erase)).toBe('photo');
    // Asked for the photo all the same.
    expect(said(usesOf(photo, ON_LOGO, 'photo').erase)).toBe('photo');
  });

  it('the layer asked for, though the selection is off it: a title is corrected too', () => {
    const { photo } = title(lit, AWAY);
    const uses = usesOf(photo, HERE, 'layer');
    expect(said(uses.erase)).toBe('layer Title');
    expect(said(uses.adjust)).toBe('layer Title');
    expect(said(uses.background)).toBe('layer Title');
  });

  it('a fill made over a picture: gone on from over it, one over another', () => {
    const { photo } = logo(lit);
    const filled = retouched(photo);
    const uses = usesOf(filled, AWAY);
    for (const use of [uses.erase, uses.fill, uses.adjust]) {
      expect(said(use)).toBe('shown Content-aware fill');
      expect(use.index).toBe(filled.steps.length);
    }
    expect(said(uses.background)).toBe('photo');
    // Erased from it: the fill selected is still the first.
    const twice = {
      ...retouched(filled, 'layer:heal'),
      selection: filled.selection,
    };
    expect(usesOf(twice, AWAY).erase.index).toBe(twice.steps.length);
    // The photo asked for: under the picture.
    expect(usesOf(twice, AWAY, 'photo').erase).toMatchObject({
      on: 'photo',
      index: 0,
    });
    // The picture selected again: over the fills on it, or they would hide it.
    const back = { ...twice, selection: photo.selection };
    expect(usesOf(back, ON_LOGO).fill.index).toBe(twice.steps.length);
  });

  it('a color filled in the selection: corrected over it, a hard edge (a path) or a soft one', async () => {
    const marked = after(lit, selectArea(lit, { kind: 'rect', rect: HERE }));
    const soft = after(marked, featherArea(marked, 2, FRAME));
    for (const [photo, kind] of [
      [marked, 'layer:path'],
      [soft, 'layer:fill'],
    ] as const) {
      const flow = await fillFlow(photo, '#ff0000', {
        frame: FRAME,
        combine: () => [],
        maskAsset: async () => null,
      });
      if (isFlowProblem(flow)) throw new Error(flow.problem);
      const edit = flow.make(photo, []);
      const filled = after(photo, edit);
      expect(stepOf(filled, edit?.result ?? '').toolId).toBe(kind);
      const uses = usesOf(filled);
      expect(uses.erase.on).toBe('layer');
      expect(uses.adjust).toMatchObject({
        on: 'layer',
        index: filled.steps.length,
      });
      expect(said(uses.background)).toBe('photo');
      // Another place: the fill is not there.
      expect(said(usesOf(filled, AWAY).erase)).toBe('photo');
    }
  });

  it('a layer locked or hidden: nothing, and why', () => {
    const { photo, id } = title(lit);
    const withStep = (change: object): PhotoDocument => ({
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === id ? { ...step, ...change } : step,
      ),
    });
    expect(usesOf(withStep({ locked: true })).erase.held).toBe('locked');
    expect(usesOf(withStep({ enabled: false })).erase.held).toBe('hidden');
  });

  it('a thing on a smart object: the smart object, whose mask stays on the picture', () => {
    const { photo, id } = logo(lit);
    const { groupId = '' } = stepOf(photo, id);
    const moved: PhotoDocument = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.groupId === groupId && step.toolId === 'layer:board'
          ? {
              ...step,
              values: {
                ...step.values,
                placement: { x: 0, y: 0, width: 0.5, height: 0.5, rotation: 0 },
              },
            }
          : step,
      ),
    };
    const box = shownBox(moved, stepOf(moved, id), FRAME);
    expect(box?.x).toBeCloseTo(0.1);
    expect(box?.width).toBeCloseTo(0.3);
    expect(usesOf(moved, { ...HERE, x: 0.15 }).erase.maskId).toBe(groupId);
  });

  it('a canvas with no photo under it: nothing to erase from, the picture the selection is on corrected', () => {
    const { photo } = logo(EMPTY);
    const off = none(photo);
    const uses = usesOf(off, ON_LOGO, 'auto', true);
    expect(said(uses.erase)).toBe('photo blank');
    expect(said(uses.fill)).toBe('photo blank');
    expect(said(uses.background)).toBe('photo blank');
    expect(said(uses.adjust)).toBe('shown Logo');
    // With a title over it, still only what is up to the picture.
    const { photo: titled } = title(photo, AWAY);
    expect(usesOf(none(titled), ON_LOGO, 'auto', true).adjust.index).toBe(
      photo.steps.length,
    );
    // The picture itself.
    expect(said(usesOf(photo, ON_LOGO, 'auto', true).erase)).toBe('layer Logo');
    // Its stain filled: the next is too.
    const filled = retouched(photo);
    const next = usesOf(filled, AWAY, 'auto', true);
    expect(next.erase.held).toBeUndefined();
    expect(next.background.held).toBe('blank');
  });

  it('an adjustment on a layer: over the whole layer, by its name', () => {
    const { photo } = logo(lit);
    const edit = addLayer(photo, { toolId: 'layer:curve', name: 'Curves' }, []);
    const curved = edit ? settle(photo, edit) : photo;
    const { adjust } = usesOf(curved, ON_LOGO);
    expect(said(adjust)).toBe('shown Logo');
    expect(adjust.index).toBe(curved.steps.length);
  });
});
