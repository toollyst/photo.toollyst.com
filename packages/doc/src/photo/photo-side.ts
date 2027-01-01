import type { FormValues } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { maskOf, ownStep } from './own-steps';

/*
 * The one order of what is done to the photo itself, under everything laid
 * over it: Camera RAW, the models that take its noise and its shake out, the lens and
 * wide angle corrections, the perspective crop, turns, the crop, what trims
 * or frames what is left, and the size. The models work for minutes on the
 * photo as it was taken, so nothing done to it after has them run again; a
 * lens is worked out from the whole picture it drew, and four corners are
 * places in the picture as it was taken, so each is the same whichever was
 * set first. Kept where a document is settled (`settle`), as steps come in
 * by many ways: the tools, the Add sheet, an agent, synced settings,
 * presets, a paste.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

export const DENOISE_TOOL = 'layer:denoise';
export const DEBLUR_TOOL = 'layer:deblur';
export const LENS_TOOL = 'layer:lens-correction';
export const WIDE_ANGLE_TOOL = 'layer:wide-angle';
export const PERSPECTIVE_CROP_TOOL = 'layer:perspective-crop';
/** Which profile the numbers of the photo's file are taken for. */
export const ASSIGN_TOOL = 'layer:assign-profile';
export const TURN_TOOL = 'layer:transform';
export const CROP_TOOL = 'layer:crop';

/** Layers the photo itself has one of, under its canvas steps. */
const PHOTO_SIDE: ReadonlySet<string> = new Set([
  ASSIGN_TOOL,
  DENOISE_TOOL,
  DEBLUR_TOOL,
  LENS_TOOL,
  WIDE_ANGLE_TOOL,
]);

/** Whether a layer of this kind, the photo's own, goes on the photo's side. */
export const isPhotoSideTool = (toolId: string) => PHOTO_SIDE.has(toolId);

/** What trims, squeezes or frames the picture a crop leaves. */
const FRAMES = 6;
/** The order, lowest first. A canvas step of no kind here stays where it was put. */
const RANK: Readonly<Record<string, number>> = {
  'layer:raw': 0,
  // What the file's numbers mean, under all that works with colors.
  [ASSIGN_TOOL]: 0.5,
  [DENOISE_TOOL]: 1,
  // On the picture without its noise, which it would take for detail.
  [DEBLUR_TOOL]: 1.5,
  [LENS_TOOL]: 2,
  [WIDE_ANGLE_TOOL]: 2,
  [PERSPECTIVE_CROP_TOOL]: 3,
  [TURN_TOOL]: 4,
  [CROP_TOOL]: 5,
  'layer:trim': FRAMES,
  'layer:content-aware-scale': FRAMES,
  'layer:framing': FRAMES,
  'layer:upscale': 7,
  'layer:resize': 7,
};

/** Whether a step trims, squeezes or frames what a crop leaves (Center subject): a new crop goes under it. */
export const framesPicture = ({ toolId }: Pick<Step, 'toolId'>) =>
  RANK[toolId] === FRAMES;

/** Canvas steps that go to their place in the order when they come in. */
const PLACED: ReadonlySet<string> = new Set([
  PERSPECTIVE_CROP_TOOL,
  TURN_TOOL,
  CROP_TOOL,
]);

/**
 * Whether a new layer is the photo's own on its side: the first of its
 * kind, without a mask. One more, or one with a mask, is laid over the
 * photo as any other.
 */
export const goesOnPhotoSide = (
  photo: Steps,
  toolId: string,
  values: FormValues = {},
): boolean =>
  isPhotoSideTool(toolId) && !maskOf({ values }) && !ownStep(photo, toolId);

/** Where a new step on the photo's side goes: over those lower in the order. */
export function photoSideIndex({ steps }: Steps, toolId: string): number {
  const rank = RANK[toolId];
  const at = steps.findIndex(
    (step) =>
      step.toolId !== 'layer:raw' &&
      !(step.photoSide && RANK[step.toolId] <= rank),
  );
  return at < 0 ? steps.length : at;
}

/** A step without its place on the photo's side, when it has what only a layer has: a mask, or a layer it is on. */
export function photoSided(step: Step): Step {
  if (!step.photoSide || !(step.groupId || maskOf(step))) return step;
  const { photoSide: _side, ...rest } = step;
  return rest;
}

/**
 * How far down a step on the photo's side, or Camera RAW, is held: under
 * every canvas step, in the order. 0 for any other canvas step.
 */
export const photoSideRank = (
  step: Pick<Step, 'toolId' | 'photoSide'>,
): number =>
  step.toolId === 'layer:raw' || step.photoSide
    ? (RANK[step.toolId] ?? 0) - 10
    : 0;

/**
 * Where among the canvas steps a new one of a kind goes: under what is
 * higher in the order, and over the last whose place nothing says (a
 * canvas size, a collage).
 */
export function placeInCanvas(canvas: readonly Step[], toolId: string): number {
  const from = canvas.findLastIndex((step) => !(step.toolId in RANK)) + 1;
  const rank = RANK[toolId];
  const at = canvas.findIndex(
    (step, index) => index >= from && RANK[step.toolId] > rank,
  );
  return at < 0 ? canvas.length : at;
}

/**
 * The canvas steps (in order, the photo's side first) with those this edit
 * brought in at their place in the order: the first perspective crop, turn
 * and crop of the photo, over what is lower and under what is higher.
 * `had` says whether a step was there before: those stay as they are
 * among themselves, as the picture people saw was made in that order, and
 * so do those that came in together.
 */
export function placedCanvas(
  canvas: readonly Step[],
  had: (step: Step) => boolean,
): Step[] {
  const there = new Set(canvas.filter(had).map(({ toolId }) => toolId));
  const coming = new Map<string, Step>();
  for (const step of canvas) {
    const { toolId } = step;
    if (PLACED.has(toolId) && !there.has(toolId) && !coming.has(toolId)) {
      coming.set(toolId, step);
    }
  }
  if (!coming.size) return [...canvas];
  const moving = new Set(coming.values());
  const rest = canvas.filter((step) => !moving.has(step));
  const before: Step[][] = Array.from({ length: rest.length + 1 }, () => []);
  for (const step of canvas) {
    if (moving.has(step)) before[placeInCanvas(rest, step.toolId)].push(step);
  }
  return before.flatMap((steps, index) =>
    index < rest.length ? [...steps, rest[index]] : steps,
  );
}
