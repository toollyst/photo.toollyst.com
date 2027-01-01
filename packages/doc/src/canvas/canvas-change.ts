import {
  getLayerSpec,
  invertHomography,
  type Size,
  sameData,
} from '@photo/engine';
import type { PhotoDocument, Step } from '../document';
import { DEBLUR_TOOL, DENOISE_TOOL } from '../photo/photo-side';
import { isStepOn, RAW_TOOL, zoneSpans } from '../read';
import { stepLayers } from '../step-layers';
import { canvasMap, mapThrough, onlyScales } from './canvas-map';
import { turnIn } from './canvas-turn';
import type { Reframe } from './reframe';

/*
 * How the picture under a photo's layers moved between two documents, from
 * the canvas steps alone: what is laid over it goes with it (`settleOn`).
 * What both begin with moves nothing (a lens, corners already straight),
 * whatever it does; crops, turns and mirrors after that are one move. What
 * else there is can't be told of from the document.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Whether a canvas step says where the picture is, or how large; else (Camera RAW, the noise a model takes out, a lens that only lightens) how it looks. */
export const movesCanvas = (step: Step): boolean =>
  step.toolId !== RAW_TOOL &&
  step.toolId !== DENOISE_TOOL &&
  step.toolId !== DEBLUR_TOOL &&
  bends(step);

/** The canvas steps that are on and move the picture, sizes at the end aside: a layer keeps its share of a picture made larger. */
export function movingSteps(photo: Steps): Step[] {
  const [start, end] = zoneSpans(photo).canvas;
  const steps = photo.steps
    .slice(start, end)
    .filter((step) => isStepOn(photo, step) && movesCanvas(step));
  while (steps.length && onlyScales(steps[steps.length - 1])) steps.pop();
  return steps;
}

/** Whether a layer on the photo's side moves the picture, as it is set: a lens that only lightens the corners doesn't. */
const bends = (step: Step) =>
  !step.photoSide ||
  (stepLayers(step) ?? []).some(({ kind, props }) => {
    const does = getLayerSpec(kind)?.bends;
    return !does || does(props);
  });

const same = (a: Step, b: Step) =>
  a === b || (a.toolId === b.toolId && sameData(a.values, b.values));

/**
 * How what is on the picture moves from `before` to `after`, `source` the
 * photo's own size: null when it doesn't, `lost` when it does and the
 * documents don't tell how (a lens put on, a photo trimmed). `drawn` says
 * how large a step came out that only drawing sizes.
 */
export function canvasChange(
  before: Steps,
  after: Steps,
  source: Size,
): Reframe | 'lost' | null {
  const [was, is] = [movingSteps(before), movingSteps(after)];
  let shared = 0;
  while (
    shared < was.length &&
    shared < is.length &&
    same(was[shared], is[shared])
  ) {
    shared++;
  }
  if (shared === was.length && shared === is.length) return null;
  const size = sizeAfter(before, was.slice(0, shared), source);
  const from = size && canvasMap(before, was.slice(shared), size);
  const to = size && canvasMap(after, is.slice(shared), size);
  const back = from && invertHomography(from.map);
  if (!to || !back) return 'lost';
  const m = mapThrough(to.map, back).map((n, _, all) => n / all[8]);
  // Row by row: across, down, moved.
  if (Math.hypot(m[6], m[7]) * Math.max(size.width, size.height) > 1e-6) {
    return 'lost';
  }
  const turned = turnIn([m[0], m[3], m[1], m[4]]);
  if (!turned) return 'lost';
  const at = { x: tidy(m[2]), y: tidy(m[5]) };
  const how: Reframe = {
    from: from.size,
    to: to.size,
    at,
    anchored: 'follow',
    ...(turned.mirror || turned.degrees ? { turned } : {}),
  };
  return how.turned ||
    at.x ||
    at.y ||
    how.from.width !== how.to.width ||
    how.from.height !== how.to.height
    ? how
    : null;
}

/** Whole pixels where a sum of floats came as near one. */
const tidy = (n: number) =>
  Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) + 0 : n;

/** How large the picture is after steps both documents have; null when only drawing tells. */
export function sizeAfter(
  photo: Steps,
  steps: readonly Step[],
  source: Size,
): Size | null {
  let size: Size | null = source;
  for (const step of steps) {
    size = size && sizeOf(photo, step, size);
  }
  return size;
}

function sizeOf(photo: Steps, step: Step, size: Size): Size | null {
  // Developed, or bent on the photo's side: the picture is as large as it was.
  if (step.photoSide || step.toolId === RAW_TOOL) return size;
  return canvasMap(photo, [step], size)?.size ?? null;
}
