import type { Placement } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type Element,
  editStepProps,
  elementEdited,
  elementFile,
  elementOf,
  followElement,
  groupIntoBoard,
  type PhotoDocument,
  placeElement,
  reframeSteps,
  removeStep,
  transformSteps,
} from '../src';
import { after, EMPTY, layered } from './fixtures';

const FRAME = { width: 1000, height: 1000 };
const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});

/** A badge: a round shape with a line, a word on it, on one layer. */
function badge(fill = '#ff0000', text = 'SALE') {
  const shape = layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'ellipse',
      fill,
      strokeWidth: 4,
      placement: box(0.1, 0.1, 0.2, 0.2),
    },
  });
  const word = layered(shape.photo, 'layer:text', {
    values: {
      text,
      position: 'free',
      placement: box(0.13, 0.17, 0.14, 0.06),
    },
  });
  const grouped = groupIntoBoard(word.photo, [shape.id, word.id], 'Badge');
  const photo = after(word.photo, grouped);
  const root = Object.values(photo.groups).find(
    ({ name }) => name === 'Badge',
  )?.id;
  if (!root) throw new Error('no layer');
  return { photo, root };
}

function kept(from: { photo: PhotoDocument; root: string }): Element {
  const made = elementOf(from.photo, [from.root], 'Badge', FRAME);
  if ('problem' in made) throw new Error(made.problem);
  return made;
}

const placementsOf = (photo: PhotoDocument, tool: string) =>
  photo.steps
    .filter(({ toolId }) => toolId === tool)
    .map(({ values }) => values.placement as Placement);

const put = (photo: PhotoDocument, element: Element, frame = FRAME) => {
  const edit = placeElement(
    photo,
    element,
    { id: 'item', was: elementFile(element).id },
    frame,
  );
  return { photo: after(photo, edit), id: edit.result };
};

const lined = (a: Placement, b: Placement) => {
  for (const key of ['x', 'y', 'width', 'height', 'rotation'] as const) {
    expect(a[key]).toBeCloseTo(b[key], 5);
  }
};

describe('an element of the library', () => {
  it('lies on a photo as large as its own just as it was, on new ids', () => {
    const element = kept(badge());
    const { photo, id } = put(EMPTY, element);
    expect(photo.groups[id]).toMatchObject({
      name: 'Badge',
      from: { id: 'item', by: 1 },
    });
    lined(
      placementsOf(photo, 'layer:shape')[0],
      box(0.1, 0.1, 0.2, 0.2) as Placement,
    );
    lined(
      placementsOf(photo, 'layer:text')[0],
      box(0.13, 0.17, 0.14, 0.06) as Placement,
    );
    const ids = new Set(element.steps.map((step) => step.id));
    expect(photo.steps.some((step) => ids.has(step.id))).toBe(false);
  });

  it('takes the same share of a larger photo, its lines with it, in the same corner', () => {
    const { photo } = put(EMPTY, kept(badge()), { width: 4000, height: 2000 });
    const [shape] = photo.steps.filter(
      ({ toolId }) => toolId === 'layer:shape',
    );
    const at = shape.values.placement as Placement;
    expect(at.width * 4000).toBeCloseTo(400, 1);
    expect(at.height * 2000).toBeCloseTo(400, 1);
    expect(at.y).toBeCloseTo(0.1, 5);
    expect(at.x).toBeCloseTo(0.1125, 5);
    // A share of the shorter side: twice the pixels, as the shape has.
    expect(shape.values.strokeWidth).toBeCloseTo(4, 5);
  });

  it('is the same file whatever its steps are called, another when it is changed', () => {
    const [a, b, c] = [badge(), badge(), badge('#0000ff')].map(
      (each) => elementFile(kept(each)).id,
    );
    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });

  it('says what keeps a layer from being kept', () => {
    const image = layered(EMPTY, 'layer:image', {
      values: { photos: ['another'] },
    });
    expect(elementOf(image.photo, [image.id], 'Logo', FRAME)).toMatchObject({
      problem: 'photos',
    });
    expect(elementOf(EMPTY, ['nope'], 'Logo', FRAME)).toEqual({
      problem: 'nothing',
    });
  });
});

describe('a layer that follows the library', () => {
  const old = kept(badge());
  const next = kept(badge('#0000ff', 'NEW'));
  const was = elementFile(next).id;

  it('changes what is on it; its place, size, turn and opacity stay', () => {
    const made = put(EMPTY, old);
    let { photo } = made;
    const { id } = made;
    photo = after(
      photo,
      transformSteps(photo, [id], {
        from: box(0.1, 0.1, 0.2, 0.2),
        to: box(0.5, 0.4, 0.4, 0.4),
        rotation: 30,
        size: FRAME,
      }),
    );
    const own = photo.steps.find((step) => step.toolId === 'layer:board');
    if (!own) throw new Error('no layer');
    photo = after(photo, editStepProps(photo, own.id, [['layer.opacity', 40]]));
    expect(elementEdited(photo, id, old, FRAME)).toBe(false);
    const edit = followElement(photo, id, old, next, was, FRAME);
    const now = after(photo, edit);
    expect(now.steps).toHaveLength(photo.steps.length);
    lined(
      placementsOf(now, 'layer:shape')[0],
      placementsOf(photo, 'layer:shape')[0],
    );
    lined(
      placementsOf(now, 'layer:text')[0],
      placementsOf(photo, 'layer:text')[0],
    );
    const [shape, text] = ['layer:shape', 'layer:text'].map((tool) =>
      now.steps.find(({ toolId }) => toolId === tool),
    );
    expect(shape?.values).toMatchObject({ fill: '#0000ff', strokeWidth: 4 });
    expect(text?.values.text).toBe('NEW');
    expect(now.steps.find(({ id: each }) => each === own.id)?.values).toEqual(
      expect.objectContaining({ opacity: 40 }),
    );
    expect(now.groups[id].from).toEqual({ id: 'item', was, by: 1 });
    expect(elementEdited(now, id, next, FRAME)).toBe(false);
  });

  it('is told apart from one changed on the photo, a crop between', () => {
    const { photo, id } = put(EMPTY, old);
    const cropped = {
      ...photo,
      steps: reframeSteps(photo, {
        from: FRAME,
        to: { width: 700, height: 500 },
        at: { x: -50, y: -30 },
      }),
    };
    const small = { width: 700, height: 500 };
    expect(elementEdited(cropped, id, old, small)).toBe(false);
    // Made smaller with the whole canvas: the same shares of it.
    expect(elementEdited(photo, id, old, { width: 500, height: 500 })).toBe(
      false,
    );
    const text = photo.steps.find(({ toolId }) => toolId === 'layer:text');
    if (!text) throw new Error('no text');
    const said = after(
      photo,
      editStepProps(photo, text.id, [['layer.text', 'MINE']]),
    );
    expect(elementEdited(said, id, old, FRAME)).toBe(true);
    expect(
      elementEdited(
        after(photo, removeStep(photo, photo.steps.indexOf(text))),
        id,
        old,
        FRAME,
      ),
    ).toBe(true);
    // Followed all the same when asked, where it is.
    const now = after(said, followElement(said, id, old, next, was, FRAME));
    lined(
      placementsOf(now, 'layer:shape')[0],
      placementsOf(said, 'layer:shape')[0],
    );
  });

  it('with brush strokes on it, moves and follows as one picture', () => {
    const drawn = (color: string) => {
      const paint = layered(EMPTY, 'layer:paint', {
        values: {
          strokes: [
            {
              size: 5,
              color,
              points: [
                [0.2, 0.2],
                [0.4, 0.4],
              ],
            },
          ],
        },
      });
      const made = elementOf(paint.photo, [paint.id], 'Mark', FRAME);
      if ('problem' in made) throw new Error(made.problem);
      return made;
    };
    const [a, b] = [drawn('#ff0000'), drawn('#00ff00')];
    const { photo, id } = put(EMPTY, a);
    const moved = after(
      photo,
      transformSteps(photo, [id], {
        from: box(0, 0, 1, 1),
        to: box(0.25, 0, 0.5, 0.5),
        size: FRAME,
      }),
    );
    const [at] = placementsOf(moved, 'layer:board');
    lined(at, box(0.25, 0, 0.5, 0.5) as Placement);
    expect(elementEdited(moved, id, a, FRAME)).toBe(false);
    const now = after(
      moved,
      followElement(moved, id, a, b, elementFile(b).id, FRAME),
    );
    lined(placementsOf(now, 'layer:board')[0], at);
    expect(JSON.stringify(now.steps)).toContain('#00ff00');
  });
});
