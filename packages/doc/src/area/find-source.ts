import {
  layerKindOf,
  type PixelBox,
  type PlaneEdges,
  type SourceAsk,
  type Stroke,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { aloneJobs, jobsOf } from '../jobs';
import { isStepOn } from '../read';
import { isRetouchStep } from '../retouch/retouch';
import {
  anyMeet,
  copiesElsewhere,
  marksOf,
  strokeMarks,
} from '../retouch/retouch-marks';
import { withLayer } from '../retouch/retouch-paint';
import {
  type Place,
  placeFor,
  type RetouchOn,
  type Seen,
  sampleAt,
} from '../retouch/retouch-place';
import { stepLayers } from '../step-layers';

/*
 * What a healing stroke's source is looked for on: the picture under what
 * was retouched where it goes, and of the strokes painted there since only
 * those that are where it looks, or that one of those copied from. So the
 * next stroke needn't wait for the last one's picture. A fill or a patch
 * there is looked at as it was drawn: that one is waited for.
 */

/** The steps a stroke is painted over: those of the photo under `place`, or what is under it on a picture's own layer. */
function askAt(
  photo: PhotoDocument,
  { index, groupId }: Place,
  stroke: Stroke,
  { frame }: Seen,
): Pick<SourceAsk, 'under' | 'alone' | 'over' | 'before'> {
  const { painted, reads } = strokeMarks('heal', stroke, frame);
  const needed: PixelBox[] = [...painted, ...reads];
  const before: SourceAsk['before'] = [];
  let base = index;
  for (; base > 0; base--) {
    const step = photo.steps[base - 1];
    if (step.groupId !== groupId || !isRetouchStep(step)) break;
    if (!isStepOn(photo, step)) continue;
    const taken = takenFrom(step, needed, before, frame);
    if (!taken) break;
  }
  const under = photo.steps.slice(0, base);
  const steps = { steps: under, groups: photo.groups };
  if (groupId && sampleAt(photo, { index, groupId }) === 'layer') {
    return {
      // Its size is what counts: what the layer is on doesn't.
      under: jobsOf({
        ...steps,
        steps: under.filter((step) => step.groupId !== groupId),
      }),
      alone: aloneJobs(steps, groupId, { unmixed: true }),
      before,
    };
  }
  const jobs = jobsOf(steps);
  if (groupId) return { under: jobs, before };
  const all = jobsOf({ ...steps, steps: photo.steps.slice(0, index) });
  return { under: jobs, over: all.slice(jobs.length), before };
}

/** Puts the strokes of a layer that are in `needed` before those over it, and what they read in `needed`; false for a fill or a patch there, or what is of another photo, which has to be drawn. */
function takenFrom(
  step: Step,
  needed: PixelBox[],
  before: SourceAsk['before'],
  frame: Seen['frame'],
): boolean {
  const kind = layerKindOf(step.toolId) ?? '';
  const { strokes, ...props } = stepLayers(step)?.[0]?.props ?? {};
  if (
    kind === 'inpaint' ||
    kind === 'patch' ||
    copiesElsewhere(props) ||
    !Array.isArray(strokes)
  ) {
    const marks = marksOf(step, frame);
    return !marks || !anyMeet(marks.painted, needed);
  }
  const plane = props.planeTop
    ? ({ top: props.planeTop, bottom: props.planeBottom } as PlaneEdges)
    : undefined;
  const all = strokes as Stroke[];
  for (let i = all.length - 1; i >= 0; i--) {
    const stroke = all[i];
    const marks = strokeMarks(kind, stroke, frame, plane);
    if (!anyMeet(marks.painted, needed)) continue;
    before.unshift({ kind, props, stroke, at: { step: step.id, index: i } });
    if (!stroke.erase) needed.push(...marks.painted, ...marks.reads);
  }
  return true;
}

/**
 * What the source of a healing stroke put `on` a photo is looked for on;
 * of one that is there already (`at`), what is under it. `place`: the best
 * one, or the next ones.
 */
export function sourceAsk(
  photo: PhotoDocument,
  { stroke, on, place = 1 }: { stroke: Stroke; on: RetouchOn; place?: number },
  seen: Seen,
): SourceAsk {
  const { from: _, found: _found, ...bare } = stroke;
  const doc = withLayer(photo, on);
  const at = placeFor(doc, on, strokeMarks('heal', bare, seen.frame), seen);
  return { ...askAt(doc, at, bare, seen), stroke: bare, place };
}

/** The same of a stroke that is painted: the `index`-th of layer `stepId`. Null when it isn't there. */
export function sourceAskOf(
  photo: PhotoDocument,
  { stepId, index }: { stepId: string; index: number },
  place: number,
  seen: Seen,
): SourceAsk | null {
  const at = photo.steps.findIndex((step) => step.id === stepId);
  const step = photo.steps[at];
  const strokes = step && (stepLayers(step)?.[0]?.props.strokes as Stroke[]);
  const stroke = strokes?.[index];
  if (!step || !stroke) return null;
  const { from: _, found: _found, ...bare } = stroke;
  // The strokes of its layer painted before it.
  const steps = photo.steps.map((each, i) =>
    i === at
      ? {
          ...each,
          values: { ...each.values, strokes: strokes.slice(0, index) },
        }
      : each,
  );
  return {
    ...askAt(
      { ...photo, steps },
      { index: at + 1, ...(step.groupId ? { groupId: step.groupId } : {}) },
      bare,
      seen,
    ),
    stroke: bare,
    place,
  };
}
