import { type Size, sameData } from '@photo/engine';

import { canvasChange, movesCanvas } from '../canvas/canvas-change';
import { hasPlacedLayers, keepLayers } from '../canvas/reframe';
import type { PhotoDocument, Step } from '../document';
import { inZoneOrder, isStepOn, zoneSpans } from '../read';
import { stepLayers } from '../step-layers';

/*
 * The photo as it was at another moment, on the canvas as it is now: what
 * the photo is compared with and what the history brush paints back. As it
 * was opened, at a snapshot or at an entry of the history, all by this one
 * function, so they never differ.
 *
 * What moves the picture (its crops, turns, corners, lens and sizes) is
 * today's: the two lie one on the other. What else is done to the photo
 * itself (its RAW values, the noise a model took out) is the moment's, and
 * the moment's layers go with the crops and turns made since.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** The layers of a moment, or null: the photo as it was opened. */
export type HistoryState = Steps | null;

/**
 * What the picture is for. Compared, an enlarging the moment hadn't is the
 * picture made larger and no more, so what a model drew into it since is
 * seen for what it is. Painted, it stays as it is now: what is painted back
 * would be a blurred patch in the file else.
 */
export type StateUse = 'compare' | 'paint';

/** Why a moment can't be drawn on today's canvas. */
export type NoState =
  /** Its layers can't be put where they were: how the photo was bent since isn't told by the document. */
  | 'moved'
  /** A step that puts the picture where it sees fit (a trim, a frame round the subject) would see another. */
  | 'judged';

export type StatePicture = { document: Steps } | { why: NoState };

const NOTHING: Steps = { steps: [], groups: {} };

const canvasOf = (photo: Steps): Step[] => {
  const [start, end] = zoneSpans(photo).canvas;
  return photo.steps.slice(start, end);
};

/** Kinds that look at the picture to say how large it is, or where in it things are. */
const JUDGES: ReadonlySet<string> = new Set([
  'layer:trim',
  'layer:content-aware-scale',
  'layer:framing',
  'layer:panorama',
]);

/** Whether a step puts the picture by what it sees of it; a lens does while it finds the upright lines itself. */
const judges = (photo: Steps, step: Step): boolean =>
  isStepOn(photo, step) &&
  (JUDGES.has(step.toolId) ||
    (step.photoSide === true &&
      (stepLayers(step) ?? []).some(
        ({ props }) =>
          props.upright !== undefined &&
          props.upright !== 'off' &&
          props.upright !== 'guided',
      )));

const UPSCALE_TOOL = 'layer:upscale';
const enlarges = (photo: Steps, step: Step) =>
  step.toolId === UPSCALE_TOOL && isStepOn(photo, step);

/** An enlarging by a model as the picture made as large, and no more. */
const onlyLarger = (step: Step): Step => {
  const { overrides: _overrides, ...rest } = step;
  const [layer] = stepLayers(step) ?? [];
  const times = layer?.props.factor === '4' ? 4 : 2;
  return {
    ...rest,
    toolId: 'layer:resize',
    values: { mode: 'scale', scale: times * 100, smoothing: 'high' },
  };
};

/**
 * The photo at a moment (`from`, or as it was opened), on the canvas as it
 * is now. `opened`: the layers its file came with, which are part of it as
 * it was opened. `source`: the photo's own size. An enlarging over what is
 * another picture now is left in: only the worker, which sees the pixels,
 * knows whether what a model drew of them is kept, and draws it smoothly
 * when it isn't (no model is asked for a look back).
 */
export function statePicture(
  photo: PhotoDocument,
  from: HistoryState,
  {
    source,
    use,
    opened = null,
  }: { source: Size; use: StateUse; opened?: HistoryState },
): StatePicture {
  const then = from ?? opened ?? NOTHING;
  const now = canvasOf(photo);
  const moving = now.filter(movesCanvas);
  const places = new Set(moving.map(({ id }) => id));
  // As opened: a RAW as the camera saw it, nothing taken out of it.
  const still = from
    ? canvasOf(from).filter(
        (step) => !movesCanvas(step) && !places.has(step.id),
      )
    : [];
  const stillNow = now.filter((step) => !movesCanvas(step));
  const looks = (of: Steps, steps: Step[]) =>
    steps
      .filter((step) => isStepOn(of, step))
      .map(({ toolId, values, overrides }) => ({ toolId, values, overrides }));

  const wasLarge = canvasOf(then).some((step) => enlarges(then, step));
  /** What comes to the step is another picture than it has now. */
  let changed = !sameData(looks(photo, stillNow), looks(then, still));
  const placed: Step[] = [];
  for (const step of moving) {
    if (changed && judges(photo, step)) return { why: 'judged' };
    if (use === 'compare' && !wasLarge && enlarges(photo, step)) {
      changed = true;
      placed.push(onlyLarger(step));
    } else placed.push(step);
  }

  const [start, end] = zoneSpans(then).layer;
  const { groups } = then;
  const steps = [
    ...inZoneOrder([...still, ...placed]),
    ...then.steps.slice(start, end),
  ];
  if (!hasPlacedLayers({ steps })) return { document: { steps, groups } };
  const selection = { kind: 'output' } as const;
  const before: PhotoDocument = { ...then, selection };
  const after: PhotoDocument = { steps, groups, selection };
  if (canvasChange(before, after, source) === 'lost') return { why: 'moved' };
  return {
    document: { steps: keepLayers(before, after, source), groups },
  };
}
