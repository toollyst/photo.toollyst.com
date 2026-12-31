import {
  type Area,
  boxOfEyes,
  EYE_SIDES,
  type EyeSide,
  type EyesLaid,
  eyesShut,
  type FaceIn,
  type FormValues,
  layEyes,
  type PartOf,
  type PixelBox,
  type Placement,
  type Size,
  sourceOfEyes,
} from '@photo/engine';

import { maskValues } from '../area/area';
import { areaBox } from '../area/area-box';
import { hasBlankBottom } from '../bottom';
import type { PhotoDocument, Step } from '../document';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts, PixelsAround } from '../flows';
import { isStepLocked } from '../read';
import { editTo, laidAt } from '../retouch/retouch-paint';
import { retouchOn, strokesPlace } from '../retouch/retouch-place';
import type { FoundFace } from './face';

/*
 * The open eyes of a person from another picture of theirs, put on a face
 * that blinked, as an edit: a patch over the photo and under its
 * adjustments, only as large as the eyes, whose pixels are the app's own and
 * whose light is met with what is round it each time it is drawn. The person
 * says which picture they come from. Another picked takes the place of the
 * one before.
 */

const PATCH_TOOL = 'layer:patch';

/** The layer another picture's eyes are on this face with; undefined when there is none. */
export function openedEyesStep(
  photo: PhotoDocument,
  { box }: Pick<FoundFace, 'box'>,
  frame: Size,
): Step | undefined {
  return photo.steps.findLast((step) => {
    if (step.toolId !== PATCH_TOOL || !step.values.asset) return false;
    const area = step.values.maskSelection as Area | null | undefined;
    const on = area && areaBox(area, frame);
    if (!on) return false;
    const [x, y] = [on.x + on.width / 2, on.y + on.height / 2];
    return (
      x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height
    );
  });
}

/** Another picture of the person: their face in it, and the pixels of a part of it, as taken. */
export type EyesFrom = FaceIn & {
  pixels(box: PixelBox): Promise<PartOf | null>;
};

export type OpenEyesPorts = Pick<
  PhotoPorts,
  'around' | 'frame' | 'keep' | 'openEyes'
> &
  Parameters<typeof hasBlankBottom>[1];

/** What was put there: the layer, and how far from each other the two pictures are along its edge, in levels. */
export type EyesOpened = { stepId: string; edge: number };

/** How far a place's edge fades: of the eye's width. */
const SOFT = 0.07;

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** The eyes' places as a layer's mask. */
function areaOfEyes(laid: EyesLaid, { width, height }: Size): Area {
  const wide = Math.max(...laid.map((each) => each.width));
  return {
    parts: laid.map(({ place }) => ({
      op: 'add',
      shape: {
        kind: 'lasso',
        path: [
          {
            closed: true,
            points: place.map(({ x, y }) => ({
              x: round5(x / width),
              y: round5(y / height),
            })),
          },
        ],
      },
    })),
    feather: round5((SOFT * wide * 100) / Math.min(width, height)),
    invert: false,
  };
}

/** The part of the pixels there are that `box` is. */
function cut(part: PixelsAround, box: PixelBox): PartOf {
  const data = new Uint8ClampedArray(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const row = y + box.y - part.y;
    if (row < 0 || row >= part.height) continue;
    const from = Math.max(0, part.x - box.x);
    const to = Math.min(box.width, part.x + part.width - box.x);
    if (to <= from) continue;
    const start = (row * part.width + box.x + from - part.x) * 4;
    data.set(
      part.data.subarray(start, start + (to - from) * 4),
      (y * box.width + from) * 4,
    );
  }
  return { ...box, data };
}

/** A square of the picture that has all of `box`. */
const squareOf = (box: PixelBox, { width, height }: Size) => ({
  x: (box.x + box.width / 2) / width,
  y: (box.y + box.height / 2) / height,
  share: (Math.max(box.width, box.height) + 4) / Math.min(width, height),
});

/**
 * Puts the open eyes of `from` on a face: those that are shut, or `sides`.
 * `no-eyes`: there are none in the other picture where they would come from.
 */
export async function openEyesFlow(
  photo: PhotoDocument,
  {
    face,
    from,
    sides,
  }: {
    face: Pick<FoundFace, 'points' | 'box'>;
    from: EyesFrom;
    sides?: readonly EyeSide[];
  },
  ports: OpenEyesPorts,
): Promise<Flow<EyesOpened>> {
  const { frame } = ports;
  const step = openedEyesStep(photo, face, frame);
  if (step && isStepLocked(photo, step)) return { problem: 'nothing' };
  const blank = !step && (await hasBlankBottom(photo, ports));
  const index = step
    ? photo.steps.indexOf(step)
    : strokesPlace(photo, retouchOn(photo, { aim: 'photo', blank })).index;
  const after = photo.steps[index - 1]?.id ?? null;
  const shut = eyesShut(face.points, frame);
  const which = sides ?? (shut.length ? shut : EYE_SIDES);
  const laid = layEyes(from, { points: face.points, of: frame }, which);
  if (!laid?.length) return { problem: 'no-eyes' };
  const box = boxOfEyes(laid, frame);
  const there = sourceOfEyes(laid, box, from.of);
  if (!there) return { problem: 'no-eyes' };
  const [[own], theirs] = await Promise.all([
    ports.around([squareOf(box, frame)], after),
    from.pixels(there),
  ]);
  if (!own || !theirs) return { problem: 'no-eyes' };
  const { pixels, edge } = await ports.openEyes({
    laid,
    own: cut(own, box),
    theirs,
  });
  const asset = await ports.keep(pixels);
  const lies: Placement = {
    x: box.x / frame.width,
    y: box.y / frame.height,
    width: box.width / frame.width,
    height: box.height / frame.height,
    rotation: 0,
  };
  const values: FormValues = {
    ...maskValues({ kind: 'area', area: areaOfEyes(laid, frame) }),
    asset,
    lies,
  };
  const label = 'Open closed eyes';
  // They are met with what is under them, wherever that changes later: only
  // the canvas they are placed on has to be the one there was.
  return guarded(
    photo,
    step ? { steps: [step.id] } : {},
    (now, others): ReturnType<typeof editTo<EyesOpened>> | null => {
      if (step) {
        const next = { ...step, values: { ...step.values, ...values } };
        return editTo(
          now,
          {
            ...now,
            steps: now.steps.map((each) => (each.id === step.id ? next : each)),
          },
          { label, result: { stepId: step.id, edge } },
        );
      }
      const place = strokesPlace(now, retouchOn(now, { aim: 'photo', blank }));
      const made = laidAt(
        now,
        { index: place.index },
        {
          toolId: PATCH_TOOL,
          values: { mode: 'patch', adapt: 'heal', byX: 0, byY: 0, ...values },
        },
        others,
      );
      return (
        made &&
        editTo(now, made.photo, { label, result: { stepId: made.id, edge } })
      );
    },
    [asset],
  );
}
