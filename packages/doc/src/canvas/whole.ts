import {
  fitAspect,
  layerSize,
  parseAspect,
  pixelRect,
  type Rect,
  type Size,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import { runsModel } from '../jobs';
import { layerCanvas } from '../layers/layer-canvas';
import { ownStep, ownSteps } from '../photo/own-steps';
import {
  CROP_TOOL,
  LENS_TOOL,
  PERSPECTIVE_CROP_TOOL,
  placeInCanvas,
  TURN_TOOL,
  WIDE_ANGLE_TOOL,
} from '../photo/photo-side';
import { wideAngleStep } from '../photo/wide-lines';
import { isStepOn, zoneSpans } from '../read';
import { stepLayers } from '../step-layers';
import { canvasChange } from './canvas-change';
import { onlyScales } from './canvas-map';
import { hasPlacedLayers, isPlaced, settleOn } from './reframe';

/*
 * The whole photo a frame is put on: what a tool that crops it shows while
 * it is in hand. The photo as developed, with nothing cut off yet, so what
 * is outside the frame is there to be taken back in.
 */

/**
 * What is put on it: the crop's frame, the four corners of the perspective
 * crop, lines for the lens's perspective, or for a wide angle correction,
 * on the picture its lens took.
 */
export type WholeUnder =
  | typeof CROP_TOOL
  | typeof PERSPECTIVE_CROP_TOOL
  | typeof LENS_TOOL
  | typeof WIDE_ANGLE_TOOL;

export type Whole = {
  /**
   * The photo with nothing cut off, what is laid over it in place. Without
   * what a model makes, as looking at it is no reason to run one, and
   * without text held at a side of what is cropped off.
   */
  photo: Pick<PhotoDocument, 'steps' | 'groups'>;
  /** The same with those left in: what it is a picture of, to tell where it lies (`pictureOn`) and whether another is the same. */
  of: Pick<PhotoDocument, 'steps' | 'groups'>;
  /** Its size, in pixels; null while only drawing tells it. */
  size: Size | null;
  /**
   * Where the photo as it is now lies on it: 0–1 of the whole, then turned
   * round its own middle, clockwise. Null when it isn't a part of it (it is
   * straightened from its corners, trimmed or framed), and for the crop,
   * whose frame is put on more than one picture (`crop-ground.ts`).
   */
  now: { box: Rect; turn: number } | null;
};

const off = (step: Step): Step =>
  step.enabled ? { ...step, enabled: false } : step;

/** Whether a text is held at a side or corner of the picture, wherever that is. */
const isHeldText = (step: Step) =>
  (stepLayers(step) ?? []).some(
    ({ kind, props }) => kind === 'text' && props.position !== 'free',
  );

/** The canvas steps with nothing cut off for `under` to frame. */
function uncut(photo: PhotoDocument, under: WholeUnder): Step[] {
  const [start, end] = zoneSpans(photo).canvas;
  const canvas = photo.steps.slice(start, end);
  if (under === LENS_TOOL) {
    // Lines are drawn on the photo as it is, but for what the lens works
    // out from the photo itself: where that puts a place can't be told.
    const lens = ownStep(photo, LENS_TOOL);
    return photo.steps.map((step) =>
      step === lens && (step.values.upright ?? 'off') !== 'off'
        ? { ...step, values: { ...step.values, upright: 'off' } }
        : step,
    );
  }
  const wide = under === WIDE_ANGLE_TOOL ? wideAngleStep(photo) : undefined;
  if (wide && !wide.photoSide) {
    return photo.steps.map((step) => (step === wide ? off(step) : step));
  }
  const from = start + frameAt(canvas, under);
  return photo.steps.map((step, index) => {
    if (index < start || index >= end) return step;
    // Corners and lines are put on the photo as it is seen, not on its
    // side; and level, all of it is there, whatever angle it is put at.
    if (step.toolId === TURN_TOOL && (under === CROP_TOOL || index >= from)) {
      return step.values.angle
        ? { ...step, values: { ...step.values, angle: 0 } }
        : step;
    }
    return index < from ? step : off(step);
  });
}

/** Where among the canvas steps the frame's own step is, or would go. A photo cropped twice is cropped anew where it was last. */
function frameAt(canvas: readonly Step[], under: WholeUnder): number {
  const own = canvas.findLastIndex(({ toolId }) => toolId === under);
  return own < 0 ? placeInCanvas(canvas, under) : own;
}

/** Where the photo now is on its whole (`size`), while turns, crops and sizes alone made it. */
function placeOf(
  photo: PhotoDocument,
  under: WholeUnder,
  size: Size,
): Whole['now'] {
  // Bent another way, it is no part of it.
  if (under === LENS_TOOL || under === WIDE_ANGLE_TOOL) return null;
  if (under === CROP_TOOL) return null;
  const [start, end] = zoneSpans(photo).canvas;
  const canvas = photo.steps.slice(start, end);
  let frame = { x: 0, y: 0, width: size.width, height: size.height };
  let turn = 0;
  let sized = false;
  // What is under the frame made the whole.
  for (const step of canvas.slice(frameAt(canvas, under))) {
    if (!isStepOn(photo, step)) continue;
    if (onlyScales(step)) {
      sized = true;
      continue;
    }
    const tool = getTool(step.toolId);
    if (sized || !tool) return null;
    if (step.toolId === TURN_TOOL && under === PERSPECTIVE_CROP_TOOL) {
      const { angle, rotate } = valuesOf(tool, step);
      if (!angle) continue;
      const cut = frame.width !== size.width || frame.height !== size.height;
      const [layer] = stepLayers(step) ?? [];
      // It lies on its side under the turn.
      const lying = Number(rotate) % 180 !== 0;
      const tilted =
        layer &&
        layerSize(
          layer,
          lying ? { width: size.height, height: size.width } : size,
        );
      if (turn || cut || !tilted) return null;
      turn = Number(angle);
      const { width, height } = tilted;
      frame = {
        x: (size.width - width) / 2,
        y: (size.height - height) / 2,
        width,
        height,
      };
      continue;
    }
    if (step.toolId !== CROP_TOOL) return null;
    const { area, aspect } = valuesOf(tool, step);
    const on = { width: frame.width, height: frame.height };
    const kept = pixelRect(
      fitAspect(area as Rect, parseAspect(aspect), on),
      on,
    );
    frame = {
      x: frame.x + kept.x,
      y: frame.y + kept.y,
      width: kept.width,
      height: kept.height,
    };
  }
  // The tilted picture is the whole turned round its middle: seen on the
  // whole, it is what leans, the other way.
  const lean = (-turn * Math.PI) / 180;
  const dx = frame.x + frame.width / 2 - size.width / 2;
  const dy = frame.y + frame.height / 2 - size.height / 2;
  const x = size.width / 2 + dx * Math.cos(lean) - dy * Math.sin(lean);
  const y = size.height / 2 + dx * Math.sin(lean) + dy * Math.cos(lean);
  return {
    box: {
      x: (x - frame.width / 2) / size.width,
      y: (y - frame.height / 2) / size.height,
      width: frame.width / size.width,
      height: frame.height / size.height,
    },
    turn: turn ? -turn : 0,
  };
}

/** Whether a picture is all of its whole, as it is. */
const isAll = (now: Whole['now']) =>
  !!now &&
  !now.turn &&
  now.box.width === 1 &&
  now.box.height === 1 &&
  now.box.x === 0 &&
  now.box.y === 0;

/**
 * The whole photo for a frame to be put on; null when that is the photo as
 * it is, nothing cut off or turned, so it needn't be drawn again. `source`
 * is the photo's own size, `drawn` as in `layerCanvas`.
 */
export function wholeOf(
  photo: PhotoDocument,
  under: WholeUnder,
  source: Size,
  drawn?: (step: Step) => Size | null,
): Whole | null {
  const steps = uncut(photo, under);
  if (steps.every((step, i) => step === photo.steps[i])) return null;
  const { groups } = photo;
  const size = layerCanvas({ steps, groups }, source, drawn);
  const now = size && placeOf(photo, under, size);
  if (isAll(now)) return null;
  // Kept on the photo's pixels, as they are when the crop is let go; where
  // they can't be, the photo with its own values alone shows.
  const bare = { ...photo, steps };
  const keeps =
    !hasPlacedLayers(photo) || canvasChange(photo, bare, source) !== 'lost';
  const { selection } = photo;
  const kept = keeps
    ? settleOn(
        photo,
        { label: '', steps, selection, result: undefined },
        source,
      )
    : bare;
  const own = keeps ? null : new Set(ownSteps(bare));
  const [, end] = zoneSpans(bare).canvas;
  return {
    size,
    now,
    of: { steps: kept.steps, groups: kept.groups },
    photo: {
      groups: kept.groups,
      steps: kept.steps.map((step, index) => {
        if (index < end) return step;
        const gone =
          runsModel(bare, step) ||
          isHeldText(step) ||
          (own && (!own.has(step) || isPlaced(step)));
        return gone ? off(step) : step;
      }),
    },
  };
}
