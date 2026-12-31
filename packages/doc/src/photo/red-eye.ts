import {
  type Circle,
  EYE_MOST,
  eyeCircle,
  eyeMark,
  type FormValues,
  faceParts,
  pupilAt,
  type Size,
  type Stroke,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { hasBlankBottom } from '../bottom';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { removeStep } from '../edits';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { isStepLocked, isStepOn } from '../read';
import { editTo, laidAt } from '../retouch/retouch-paint';
import { retouchOn, strokesPlace } from '../retouch/retouch-place';
import { orderFaces } from './face';

/*
 * What a flash left in eyes, as an edit: each eye a mark on one layer over
 * the photo and under its adjustments, a layer for people's and one for
 * pets'. The pupil is found in the picture's own pixels round where a hand
 * pressed, or in the eyes of the faces on it; where there is none, nothing
 * is marked.
 */

export const RED_EYE_TOOL = 'layer:red-eye';

export type EyesOf = 'red' | 'pet';
/** A place pressed (0–1), and how far round it to look (in the photo's pixels) when a hand said. */
export type EyePlace = { x: number; y: number; r?: number };
export type EyeSettings = {
  pupil: number;
  darken: number;
  catchlight: boolean;
};

export const isRedEyeStep = (step: Pick<Step, 'toolId'> | undefined) =>
  step?.toolId === RED_EYE_TOOL;

const setAs = (step: Step, key: string): unknown => {
  const tool = getTool(step.toolId);
  return tool && valuesOf(tool, step)[key];
};

/** The eyes marked on a layer. */
export const eyesOf = (step: Step): readonly Stroke[] =>
  (setAs(step, 'eyes') as Stroke[] | undefined) ?? [];

/** Whose eyes a layer is for. */
export const eyesKind = (step: Step): EyesOf =>
  setAs(step, 'type') === 'pet' ? 'pet' : 'red';

/** The layer eyes of a kind are marked on: the one selected, else the last there is. */
export function redEyeStep(
  photo: PhotoDocument,
  kind: EyesOf,
): Step | undefined {
  const { selection } = photo;
  const all = photo.steps.filter(
    (step) =>
      isRedEyeStep(step) &&
      !step.groupId &&
      eyesKind(step) === kind &&
      eyesOf(step).length > 0 &&
      isStepOn(photo, step) &&
      !isStepLocked(photo, step),
  );
  return (
    all.find(
      ({ id }) => selection.kind === 'step' && selection.stepId === id,
    ) ?? all.at(-1)
  );
}

/** What eyes found are put on: the layer, and which of its marks they are. */
export type EyesMarked = { stepId: string; eyes: number[] };

/** Marks eyes on the layer of their kind, or on a new one at `index`. */
export function markEyes(
  photo: PhotoDocument,
  {
    kind,
    eyes,
    index,
    set = {},
  }: {
    kind: EyesOf;
    eyes: readonly Stroke[];
    index: number;
    set?: Partial<EyeSettings>;
  },
  others: string[],
): Edit<EyesMarked> | null {
  if (!eyes.length) return null;
  const label = 'Fix red eyes';
  const step = redEyeStep(photo, kind);
  if (step) {
    const before = eyesOf(step);
    const next = {
      ...step,
      values: { ...step.values, ...set, eyes: [...before, ...eyes] },
    };
    return editTo(
      photo,
      {
        ...photo,
        steps: photo.steps.map((each) => (each === step ? next : each)),
      },
      {
        label,
        result: {
          stepId: step.id,
          eyes: eyes.map((_, i) => before.length + i),
        },
      },
    );
  }
  const values: FormValues = { type: kind, ...set, eyes: [...eyes] };
  const made = laidAt(
    photo,
    { index },
    { toolId: RED_EYE_TOOL, values },
    others,
  );
  return (
    made &&
    editTo(photo, made.photo, {
      label,
      result: { stepId: made.id, eyes: eyes.map((_, i) => i) },
    })
  );
}

/** Takes the mark of one eye away; the last takes its layer with it. */
export function unmarkEye(
  photo: PhotoDocument,
  stepId: string,
  index: number,
): Edit | null {
  const step = photo.steps.find(({ id }) => id === stepId);
  if (!step || !isRedEyeStep(step)) return null;
  const eyes = eyesOf(step);
  if (!eyes[index]) return null;
  const label = 'Take back an eye';
  if (eyes.length === 1) {
    const gone = removeStep(photo, photo.steps.indexOf(step));
    return gone && { ...gone, label, result: undefined };
  }
  const values = { ...step.values, eyes: eyes.filter((_, i) => i !== index) };
  return editTo(
    photo,
    {
      ...photo,
      steps: photo.steps.map((each) =>
        each === step ? { ...step, values } : each,
      ),
    },
    { label, result: undefined },
  );
}

/** How wide a square round a press is read, of the picture's shorter side: all the widest look goes over, or a sleeve would end where it does. */
const ROUND = 2.1 * EYE_MOST;
/** And round a circle a hand drew, of how far it goes. */
const ROUND_DRAWN = 4.6;
/** Of an eye's width: how far from its middle its pupil may be. */
const LOOKS_ASIDE = 0.3;
/** How large a pupil may be, of its eye's width. */
const SIZES = [0.05, 0.32] as const;
/** In the eyes of a face nobody pressed, the red has to be this clear, in levels. */
const CLEAR = 38;

export type RedEyePorts = Pick<PhotoPorts, 'around' | 'faces' | 'frame'> &
  Parameters<typeof hasBlankBottom>[1];

type Look = { at: EyePlace; share: number; aside?: number; eye?: number };

/** The middle and the width of each eye of the faces found, 0–1 and in the picture's pixels. */
function eyesOfFaces(
  faces: readonly number[][],
  { width, height }: Size,
): Look[] {
  const short = Math.min(width, height);
  return orderFaces(faces).flatMap(({ points }) => {
    const parts = faceParts(points, width, height);
    return (parts?.eyes ?? []).map((line): Look => {
      const xs = line.map(({ x }) => x);
      const ys = line.map(({ y }) => y);
      const [left, right] = [Math.min(...xs), Math.max(...xs)];
      const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
      const eye = Math.hypot(right - left, bottom - top);
      return {
        at: {
          x: (left + right) / 2 / width,
          y: (top + bottom) / 2 / height,
          r: eye * LOOKS_ASIDE,
        },
        share: (1.6 * eye) / short,
        aside: eye * LOOKS_ASIDE,
        eye,
      };
    });
  });
}

const meets = (a: Circle, b: Circle) =>
  Math.hypot(a.x - b.x, a.y - b.y) < 0.6 * Math.max(a.r, b.r);

/**
 * Finds the pupils a flash lit where a hand pressed (`at`), or in the eyes
 * of every face (`'faces'`), and marks them: one undo. `no-red`: there is
 * none; `already`: all of them are marked.
 */
export async function redEyeFlow(
  photo: PhotoDocument,
  {
    kind,
    at,
    set,
  }: {
    kind: EyesOf;
    at: readonly EyePlace[] | 'faces';
    set?: Partial<EyeSettings>;
  },
  ports: RedEyePorts,
): Promise<Flow<EyesMarked>> {
  const step = redEyeStep(photo, kind);
  const blank = !step && (await hasBlankBottom(photo, ports));
  const index = step
    ? photo.steps.indexOf(step)
    : strokesPlace(photo, retouchOn(photo, { aim: 'photo', blank })).index;
  const after = photo.steps[index - 1]?.id ?? null;
  let looks: Look[];
  if (at === 'faces') {
    const faces = await ports.faces();
    if (!faces.length) return { problem: 'no-face', count: 0 };
    looks = eyesOfFaces(faces, ports.frame);
  } else {
    looks = at.map((each) => ({
      at: each,
      share: each.r
        ? (ROUND_DRAWN * each.r) /
          Math.min(ports.frame.width, ports.frame.height)
        : ROUND,
    }));
  }
  const marked = step ? eyesOf(step) : [];
  const found: { circle: Circle; mark: Stroke }[] = [];
  let already = 0;
  const parts = await ports.around(
    looks.map(({ at: { x, y }, share }) => ({ x, y, share })),
    after,
  );
  for (const [i, { width, height, data, x, y, of }] of parts.entries()) {
    const { at: place, aside, eye } = looks[i];
    const scale = of.width / ports.frame.width;
    const spot = {
      x: place.x * of.width - x,
      y: place.y * of.height - y,
      ...(place.r ? { r: place.r * scale } : {}),
    };
    const short = Math.min(of.width, of.height);
    const its = pupilAt(data, width, height, spot, short, kind);
    if (!its) continue;
    const { circle, pupil } = its;
    if (eye && aside) {
      const off = Math.hypot(pupil.cx - spot.x, pupil.cy - spot.y);
      const wide = (2 * pupil.reach) / (eye * scale);
      if (off > aside * scale || pupil.over < CLEAR) continue;
      if (wide < SIZES[0] || wide > 2 * SIZES[1]) continue;
    }
    const on = { ...circle, x: circle.x + x, y: circle.y + y };
    const there = [
      ...marked.map((each) => eyeCircle(each, of.width, of.height)),
      ...found.map((each) => each.circle),
    ];
    if (there.some((each) => meets(each, on))) already++;
    else found.push({ circle: on, mark: eyeMark(on, of.width, of.height) });
  }
  if (!found.length) return { problem: already ? 'already' : 'no-red' };
  const eyes = found.map(({ mark }) => mark);
  // Told in the picture under it: another there, other eyes.
  const under = (now: PhotoDocument) => {
    const end = now.steps.findIndex(({ id }) => id === after);
    return after && end < 0 ? null : now.steps.slice(0, end + 1);
  };
  return guarded(photo, { also: under }, (now, others) => {
    const end = now.steps.findIndex(({ id }) => id === after);
    return markEyes(now, { kind, eyes, index: end + 1, set }, others);
  });
}
