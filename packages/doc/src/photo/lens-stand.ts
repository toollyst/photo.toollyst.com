import {
  applyHomography,
  defaultValues,
  type FormValues,
  type Homography,
  invertHomography,
  type LensSettings,
  lensPlaces,
  NO_LENS,
  type Size,
  type Standing,
  type StandLine,
  type Stroke,
  sameData,
  standUp,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { canvasMap } from '../canvas/canvas-map';
import {
  NOT_TURNED,
  onItsSide,
  seenPoint,
  type Turn,
  takenPoint,
  turnOf,
} from '../canvas/turn';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { editStepProps, insertStep, setToolProp } from '../edits';
import { layerCanvas } from '../layers/layer-canvas';
import { boardOf, inGroup, RAW_TOOL, zoneSpans } from '../read';
import { ownStep } from './own-steps';
import {
  LENS_TOOL,
  PERSPECTIVE_CROP_TOOL,
  photoSideIndex,
  TURN_TOOL,
  WIDE_ANGLE_TOOL,
} from './photo-side';

/*
 * The perspective of the photo's own Lens correction, set as it is seen:
 * walls stood up by what is found in the photo or drawn on it, whatever
 * the photo is turned, straightened and cropped to after the lens. What is
 * written is the correction's own sliders, so all of it can be moved by
 * hand again. One that isn't the photo's own (`lens`, its step's id: on a
 * layer, over others) is set the same, by the picture it is put on.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;
type XY = { x: number; y: number };
/** A line drawn along what should stand straight or lie level, 0–1 of the photo as seen. */
export type Guide = { a: XY; b: XY };

/** As many lines as Lightroom's guides. */
export const MOST_GUIDES = 4;

const settingsOf = (step: Step | undefined): LensSettings => {
  const tool = getTool(LENS_TOOL);
  return step?.enabled && tool
    ? ({ ...NO_LENS, ...valuesOf(tool, step), upright: 'off' } as LensSettings)
    : NO_LENS;
};

export type LensGround = {
  step: Step | undefined;
  settings: LensSettings;
  /** The picture it is put on, and what it makes: as large. */
  size: Size;
  /** What is done after it: its pixels to those of the photo as seen. */
  over: Homography;
  /** The photo as seen, in pixels. */
  seen: Size;
  /** How the photo is turned over it. */
  turn: Turn;
};

/** The photo's own Lens correction, if it has one, or `lens`; null when that is gone. */
function lensAt(photo: Steps, lens?: string) {
  const own = ownStep(photo, LENS_TOOL);
  if (lens === undefined || own?.id === lens) return { own: true, step: own };
  const step = photo.steps.find(({ id }) => id === lens);
  return step ? { own: false, step } : null;
}

/**
 * What the photo's own Lens correction (or `lens`) is put on and what comes
 * after it; null when a step in between moves the photo where only drawing
 * tells (a wide angle correction, a border, a frame round the subject).
 */
export function groundOf(
  photo: Steps,
  source: Size,
  lens?: string,
): LensGround | null {
  const found = lensAt(photo, lens);
  if (!found) return null;
  const { step } = found;
  const { groups } = photo;
  const [start, end] = zoneSpans(photo).canvas;
  // One among the layers, or made before lenses had their place, is over
  // the canvas.
  const laid = !!step && !step.photoSide;
  const at = laid
    ? end
    : step
      ? photo.steps.indexOf(step)
      : photoSideIndex(photo, LENS_TOOL);
  const size = layerCanvas(
    { steps: photo.steps.slice(start, at), groups },
    source,
  );
  if (!size) return null;
  const after = laid ? [] : photo.steps.slice(step ? at + 1 : at, end);
  const over = canvasMap(photo, after, size);
  return (
    over && {
      step,
      settings: settingsOf(step),
      size,
      over: over.map,
      seen: over.size,
      turn: laid ? NOT_TURNED : turnOf({ steps: after, groups }),
    }
  );
}

/** Whether lines can be drawn on the photo as it is seen, for its lens (`groundOf`). */
export const canStand = (photo: Steps, source: Size, lens?: string): boolean =>
  !!groundOf(photo, source, lens);

/** Where a place of what the lens makes (0–1) is on the photo as seen, in its pixels. */
export const toSeen =
  ({ over, size }: LensGround) =>
  ({ x, y }: XY): XY => {
    const [sx, sy] = applyHomography(over, x * size.width, y * size.height);
    return { x: sx, y: sy };
  };

/** What a perspective set by hand, a button or lines writes. */
export type Perspective = Standing & {
  upright: 'off';
  guides: Stroke[];
};

const close = (n: number) => Math.round(n * 100) / 100 || 0;
const within = (n: number, most: number) =>
  Math.max(-most, Math.min(most, close(n)));

export const written = (
  made: Standing,
  guides: Stroke[] = [],
): Perspective => ({
  rotate: within(made.rotate, 45),
  vertical: within(made.vertical, 100),
  horizontal: within(made.horizontal, 100),
  upright: 'off',
  guides,
});

/* ---------- what is looked at to straighten it ---------- */

/** A Lens correction with none of its perspective: only what its lens did undone. */
const BARE = {
  vertical: 0,
  horizontal: 0,
  rotate: 0,
  aspect: 0,
  scale: 100,
  offsetX: 0,
  offsetY: 0,
  upright: 'off',
  constrain: false,
  projection: 0,
};
/** One that isn't turned, its keystones as they are. */
const UNTURNED = {
  rotate: 0,
  upright: 'off',
  constrain: false,
  projection: 0,
};

const withValues = (step: Step, values: Record<string, unknown>): Step => ({
  ...step,
  values: { ...step.values, ...values },
});

/** Whether a Lens correction does nothing but its perspective: without that it is as if there were none. */
function onlyStands(step: Step): boolean {
  const tool = getTool(step.toolId);
  if (!tool) return false;
  const plain = defaultValues(tool);
  return Object.entries(valuesOf(tool, step)).every(
    ([key, value]) =>
      key in BARE ||
      key === 'guides' ||
      key === 'projectionKeeps' ||
      sameData(value, plain[key]),
  );
}

/** What a Lens correction that isn't the photo's own is put on: all there is under it, or what is on its layer. */
function underLens(photo: Steps, lens: Step): Step[] {
  const under = photo.steps.slice(0, photo.steps.indexOf(lens));
  const board = boardOf(photo, lens);
  if (!board) return under;
  const canvas = zoneSpans(photo).canvas[1];
  return under.filter(
    (step, index) => index < canvas || inGroup(photo, step, board.id),
  );
}

/**
 * What walls are looked for in: the photo with its lens's distortion
 * undone and turned as it is seen, with none of its perspective, its
 * straightening or its crop, so it is the same however often it is asked.
 */
export function wallsDocument(photo: Steps, lens?: string): Steps {
  const { groups } = photo;
  const found = lensAt(photo, lens);
  if (!found) return { groups, steps: [] };
  const { own, step } = found;
  const [start, end] = zoneSpans(photo).canvas;
  const canvas = photo.steps.slice(start, end);
  const bare = step && withValues(step, BARE);
  if (step && bare && !step.photoSide) {
    return {
      groups,
      steps: [...(own ? canvas : underLens(photo, step)), bare],
    };
  }
  const at = step ? canvas.indexOf(step) : photoSideIndex(photo, LENS_TOOL);
  return {
    groups,
    steps: canvas.flatMap((each, index) => {
      if (each === step) return bare && !onlyStands(bare) ? bare : [];
      if (each.toolId === TURN_TOOL) return withValues(each, { angle: 0 });
      const under =
        index < at &&
        (each.toolId === WIDE_ANGLE_TOOL || each.toolId === LENS_TOOL);
      return each.toolId === RAW_TOOL || under ? each : [];
    }),
  };
}

/**
 * What a photo is made level by: all of it with its lens corrected and
 * turned as it is seen, but not straightened, so it leans as much however
 * often it is asked.
 */
export function levelDocument(photo: Steps): Steps {
  const [start, end] = zoneSpans(photo).canvas;
  const { groups } = photo;
  const laid = ownStep(photo, LENS_TOOL);
  return {
    groups,
    steps: [
      ...photo.steps.slice(start, end).flatMap((step) => {
        if (step.toolId === TURN_TOOL) return withValues(step, { angle: 0 });
        const under =
          step.toolId === RAW_TOOL ||
          step.toolId === LENS_TOOL ||
          step.toolId === WIDE_ANGLE_TOOL ||
          step.toolId === PERSPECTIVE_CROP_TOOL;
        return under ? step : [];
      }),
      ...(laid && !laid.photoSide ? [laid] : []),
    ],
  };
}

/** `levelDocument` for the turn of a Lens correction itself: not turned by it, and what is straightened after it told apart. */
export function lensLevelDocument(photo: Steps, lens?: string): Steps {
  const { groups } = photo;
  const found = lensAt(photo, lens);
  if (!found) return { groups, steps: [] };
  const { own, step } = found;
  if (step && !step.photoSide) {
    const under = own
      ? photo.steps.slice(...zoneSpans(photo).canvas)
      : underLens(photo, step);
    return { groups, steps: [...under, withValues(step, UNTURNED)] };
  }
  const { steps } = levelDocument(photo);
  return {
    groups,
    steps: steps.map((each) =>
      each === step ? withValues(each, UNTURNED) : each,
    ),
  };
}

/**
 * The photo straightened so what leans by `lean` degrees (clockwise) in
 * `levelDocument`'s picture is level, as one edit; null when it is.
 */
export function levelBy(
  photo: PhotoDocument,
  lean: number,
  others: string[] = [],
): Edit<string> | null {
  const angle = within(-lean, 45);
  if (angle === turnOf(photo).angle) return null;
  const made = setToolProp(photo, {
    toolId: TURN_TOOL,
    path: 'layer.angle',
    value: angle,
    index: 0,
    others,
  });
  if (!made) return null;
  const { key: _key, live: _live, ...edit } = made;
  return { ...edit, label: 'Straighten', again: { find: 'level' } };
}

/** What of the perspective is set by a slider with a direction, or a turn. */
const LEANS = ['rotate', 'vertical', 'horizontal'] as const;

/** Whether a Lens correction has a perspective: by its sliders, or measured as it is drawn. */
const hasPerspective = ({ values }: Step) =>
  LEANS.some((key) => Number(values[key] ?? 0)) ||
  (values.upright ?? 'off') !== 'off';

/**
 * Sets the perspective of the photo's own Lens correction, which is added
 * when it has none, or of `lens`, as one edit. The first perspective it gets
 * hides the empty edges it makes (`constrain`). Null when nothing changes.
 */
export function setPerspective(
  photo: PhotoDocument,
  perspective: Perspective,
  others: string[] = [],
  lens?: string,
): Edit<string> | null {
  const label = 'Perspective';
  const { selection } = photo;
  const found = lensAt(photo, lens);
  if (!found) return null;
  const { step } = found;
  if (!step) {
    const plain = LEANS.every((key) => !perspective[key]);
    if (plain && !perspective.guides.length) return null;
    const added = insertStep(
      { ...photo, selection: { kind: 'output' } },
      {
        toolId: LENS_TOOL,
        index: 0,
        values: { ...perspective, constrain: true } as FormValues,
        others,
      },
    );
    return added && { ...added, label, selection };
  }
  const { values } = step;
  const next = {
    ...perspective,
    ...(hasPerspective(step) ? {} : { constrain: true }),
  };
  const changed = Object.entries(next).filter(
    ([key, value]) =>
      !sameData(values[key] ?? (key === 'guides' ? [] : undefined), value),
  );
  if (!changed.length) return null;
  const set = editStepProps(
    photo,
    step.id,
    changed.map(([key, value]) => [`layer.${key}`, value]),
  );
  return set && { label, steps: set.steps, selection, result: step.id };
}

/* ---------- lines drawn on it ---------- */

const lineOf = ({ points }: Stroke): StandLine => ({
  a: { x: points[0], y: points[1] },
  b: { x: points[points.length - 2], y: points[points.length - 1] },
});

const strokeOf = ({ a, b }: StandLine): Stroke => ({
  points: [a.x, a.y, b.x, b.y].map((n) => Math.round(n * 1e6) / 1e6),
  size: 1,
  erase: false,
});

/** The lines drawn on the photo for its lens, where they are seen now. */
export function guidesOf(photo: Steps, source: Size): Guide[] {
  const ground = groundOf(photo, source);
  if (!ground?.step) return [];
  const { size, settings, seen } = ground;
  const { to } = lensPlaces(size, settings);
  const place = (at: XY) => {
    const { x, y } = toSeen(ground)(to(at));
    return { x: x / seen.width, y: y / seen.height };
  };
  return ((ground.step.values.guides ?? []) as Stroke[]).map((guide) => {
    const { a, b } = lineOf(guide);
    return { a: place(a), b: place(b) };
  });
}

/**
 * The perspective that lines drawn on the photo as it is seen now ask for:
 * each upright or level, whichever it is nearer. With none, no perspective.
 * Null when they can't be placed under what is done after the lens.
 */
export function standByGuides(
  photo: Steps,
  guides: readonly Guide[],
  source: Size,
): Perspective | null {
  const ground = groundOf(photo, source);
  if (!ground) return null;
  const { size, settings, seen, over } = ground;
  const back = invertHomography(over);
  if (!back) return null;
  const { from } = lensPlaces(size, settings);
  const place = ({ x, y }: XY): XY => {
    const [u, v] = applyHomography(back, x * seen.width, y * seen.height);
    return from({ x: u / size.width, y: v / size.height });
  };
  const lines = guides
    .slice(0, MOST_GUIDES)
    .map(({ a, b }): StandLine => ({ a: place(a), b: place(b) }));
  const made = standUp(lines, size, settings, toSeen(ground));
  return written(
    made ?? { rotate: 0, vertical: 0, horizontal: 0 },
    lines.map(strokeOf),
  );
}

/* ---------- its sliders, as they are seen ---------- */

/** The sliders with a direction, those of the panel. */
export type PerspectiveSliders = {
  rotate: number;
  vertical: number;
  horizontal: number;
  aspect: number;
  offsetX: number;
  offsetY: number;
};

/** A direction through how the photo is turned. */
const way =
  (through: typeof seenPoint) =>
  (turn: Turn, { x, y }: XY): XY => {
    const at = through(turn, { x: x + 0.5, y: y + 0.5 });
    return { x: at.x - 0.5, y: at.y - 0.5 };
  };

const turnedSliders = (
  turn: Turn,
  sliders: PerspectiveSliders,
  through: typeof seenPoint,
): PerspectiveSliders => {
  const to = way(through);
  const lean = to(turn, { x: sliders.horizontal, y: sliders.vertical });
  const off = to(turn, { x: sliders.offsetX, y: sliders.offsetY });
  const exact = (n: number) => Math.round(n * 1e6) / 1e6 || 0;
  return {
    // In a mirror it turns the other way.
    rotate: turn.flipH === turn.flipV ? sliders.rotate : -sliders.rotate || 0,
    horizontal: exact(lean.x),
    vertical: exact(lean.y),
    // Wider is taller on its side.
    aspect: onItsSide(turn) ? -sliders.aspect || 0 : sliders.aspect,
    offsetX: exact(off.x),
    offsetY: exact(off.y),
  };
};

/** The lens's perspective as a photo turned over it shows it: up is up. */
export const seenSliders = (photo: Steps, sliders: PerspectiveSliders) =>
  turnedSliders(lensTurn(photo), sliders, seenPoint);

/** The other way: what to write for sliders as they are seen. */
export const takenSliders = (photo: Steps, sliders: PerspectiveSliders) =>
  turnedSliders(lensTurn(photo), sliders, takenPoint);

/** How the photo is turned over its lens. */
function lensTurn(photo: Steps): Turn {
  const step = ownStep(photo, LENS_TOOL);
  return step && !step.photoSide ? NOT_TURNED : turnOf(photo);
}
