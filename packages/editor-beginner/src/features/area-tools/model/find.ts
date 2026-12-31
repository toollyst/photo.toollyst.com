import type { AreaChange, PickMade } from '@photo/doc';
import { aimedAt, findArea, type ReadThing, retakePicked } from '@photo/editor';
import type {
  AreaShape,
  ObjectTake,
  RangePreset,
  Rect,
  Size,
} from '@photo/engine';
import { create } from 'zustand';

import type { XY } from '../lib/box';
import { changeByKeys, type Held } from '../lib/keys';
import { goBy } from './find-values';
import { useAreaTools } from './options';
import { saysOf } from './reading';

/*
 * What a hand asks to be found: by a button, by a press on the photo, by a
 * name in a list. All of it goes one way (`findArea`), combined with what
 * is selected as the shapes drawn are.
 */

/** What each tool that finds, finds, by its id. */
export const FINDERS: Readonly<Record<string, ReadThing | undefined>> = {
  'select-people': 'people',
  'select-object': 'object',
  'select-color': 'color',
  'depth-range': 'depth',
};

const areaOf = (photoId: string) => aimedAt(photoId)?.area;

/** With nothing selected it is a new selection, whatever the way to combine. */
const changeOf = (photoId: string, change: AreaChange): AreaChange =>
  areaOf(photoId) ? change : 'replace';

/** Finds by a press alone, combined as the keys held say, else as is set. */
export function pressFind(
  photoId: string,
  thing: 'subject' | 'background' | 'sky' | 'focus',
  keys: Held,
) {
  const change = changeByKeys(keys) ?? useAreaTools.getState().change;
  const how = changeOf(photoId, change);
  if (thing === 'focus') {
    const values = goBy(photoId, thing);
    return findArea(
      photoId,
      thing,
      async () => ({ kind: thing, ...values() }),
      how,
    );
  }
  const shape: AreaShape =
    thing === 'background'
      ? {
          kind: 'area',
          area: {
            parts: [{ op: 'add', shape: { kind: 'subject' } }],
            feather: 0,
            invert: true,
          },
        }
      : { kind: thing };
  return findArea(photoId, thing, shape, how);
}

/** Which of a thing's answers differ, of the one pressed on last: known once it is found. */
const useTakes = create<{ of: string; takes: readonly ObjectTake[] | null }>(
  () => ({ of: '', takes: null }),
);

const takesName = (shape: AreaShape | null) =>
  shape?.kind === 'object' && shape.at
    ? JSON.stringify([shape.at, shape.upTo])
    : '';

const noteTakes = (made: PickMade | null) => {
  if (made?.takes) {
    useTakes.setState({ of: takesName(made.shape), takes: made.takes });
  }
};

/** Those of the thing pressed on last that differ from one another; null: not known (an agent pressed on it), any may. */
export const useTakesOf = (shape: AreaShape | null) =>
  useTakes(({ of, takes }) => (of && of === takesName(shape) ? takes : null));

/** Takes a part of the thing pressed on last, all of it, or between. */
export const retake = (photoId: string, take: ObjectTake) =>
  void retakePicked(photoId, take);

/** Finds what is at a pixel of the picture; nothing off it. */
export async function pickAt(
  photoId: string,
  thing: ReadThing,
  { x, y }: XY,
  change: AreaChange,
  { width, height }: Size,
) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  // The pixel's middle: where it is painted for, too.
  const at = {
    x: (Math.floor(x) + 0.5) / width,
    y: (Math.floor(y) + 0.5) / height,
  };
  const how = changeOf(photoId, change);
  switch (thing) {
    case 'object':
      noteTakes(
        await findArea(
          photoId,
          thing,
          { kind: thing, at, rect: { ...at, width: 0, height: 0 } },
          how,
        ),
      );
      return;
    case 'color': {
      const values = goBy(photoId, thing);
      await findArea(
        photoId,
        thing,
        async () => ({ kind: thing, ...at, ...values() }),
        how,
      );
      return;
    }
    case 'people': {
      const values = goBy(photoId, thing);
      // Who is there is known once the photo is read.
      await findArea(
        photoId,
        thing,
        async () => {
          const person = await saysOf(photoId, thing)?.told(at.x, at.y);
          return person === null || person === undefined
            ? null
            : { kind: thing, person, ...values() };
        },
        how,
      );
      return;
    }
    case 'depth': {
      const values = goBy(photoId, thing);
      await findArea(
        photoId,
        thing,
        async () => {
          const far = await saysOf(photoId, thing)?.told(at.x, at.y);
          if (far === null || far === undefined) return null;
          return { kind: thing, ...depthRound(values(), far) };
        },
        how,
      );
    }
  }
}

/** A range as wide as it is, with a depth in its middle, as far as there is room. */
export function depthRound<Range extends { near: number; far: number }>(
  range: Range,
  depth: number,
): Range {
  const wide = range.far - range.near;
  const near = Math.min(100 - wide, Math.max(0, Math.round(depth - wide / 2)));
  return { ...range, near, far: near + wide };
}

/** Finds the thing in a box of the picture's pixels. */
export const pickInBox = (
  photoId: string,
  box: Rect,
  change: AreaChange,
  { width, height }: Size,
) =>
  findArea(
    photoId,
    'object',
    {
      kind: 'object',
      rect: {
        x: box.x / width,
        y: box.y / height,
        width: box.width / width,
        height: box.height / height,
      },
    },
    changeOf(photoId, change),
  );

/** Selects a person of the list (0 the leftmost), or everyone (null), in the parts set. */
export const pickPerson = (
  photoId: string,
  person: number | null,
  keys: Held,
) => {
  const values = goBy(photoId, 'people');
  return findArea(
    photoId,
    'people',
    async () => ({ kind: 'people', person, ...values() }),
    changeOf(photoId, changeByKeys(keys) ?? useAreaTools.getState().change),
  );
};

/** Selects the depths set, as they are once they are found. */
export const pickDepth = (photoId: string) => {
  const values = goBy(photoId, 'depth');
  return findArea(
    photoId,
    'depth',
    async () => ({ kind: 'depth', ...values() }),
    changeOf(photoId, useAreaTools.getState().change),
  );
};

/** Selects a ready color. */
export const pickReady = (photoId: string, select: RangePreset, keys: Held) => {
  const values = goBy(photoId, 'range');
  return findArea(
    photoId,
    'color',
    async () => ({ kind: 'range', select, colors: [], ...values() }),
    changeOf(photoId, changeByKeys(keys) ?? useAreaTools.getState().change),
  );
};

/** Finds the things called so, combined with what is selected as is set. */
export const findNamed = (photoId: string, words: string) =>
  findArea(
    photoId,
    'named',
    { kind: 'named', words, boxes: [] },
    changeOf(photoId, useAreaTools.getState().change),
  );
