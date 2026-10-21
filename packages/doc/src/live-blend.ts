// Illustrator's Blend as a live object: the steps between two shapes,
// paths or texts are made again whenever either end (or its spine)
// changes, so moving, recoloring or reshaping an end eases everything
// between. The blend is kept in the layout (which ends, which steps it
// made, its spacing and spine); the steps it made are ordinary layers, so
// drawing, files and reading know nothing of it. Each settle makes them
// again from the ends; deleting an end or one of its steps, or Expand,
// leaves the steps as they are and forgets the blend.

import {
  boxToImage,
  type PathXY,
  polylineOf,
  type Size,
  walkLine,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { blendable, blendValue, MAX_BLEND_STEPS } from './blend';
import type { DocumentLayout, PhotoDocument, Step } from './document';
import { type Edit, toolStep, withoutSteps } from './edit';
import { outlineOf } from './paths';

/** How many steps a blend makes (Illustrator's Spacing). */
export type BlendSpacing =
  /** As many as the colors (or, of one color, the way between) need to look continuous. */
  | { kind: 'smooth' }
  | { kind: 'steps'; count: number }
  /** One every so far along the way, % of the picture's shorter side. */
  | { kind: 'distance'; every: number };

export type LiveBlend = {
  id: string;
  from: string;
  to: string;
  /** The steps it made, in order from `from`. */
  steps: string[];
  spacing: BlendSpacing;
  /** A path layer the steps lie along (Replace Spine); the straight way when none. */
  spine?: string;
  /** Along the spine: the steps turned with it (Align to Path), or as they are (Align to Page). */
  orient?: 'page' | 'path';
  /** The picture's size when it was made, for the ends' outlines. */
  frame: Size;
};

const HEX = /^#[0-9a-f]{6}$/i;

/** The most any one channel of the ends' colors differs, 0–255. */
function colorGap(a: Record<string, unknown>, b: Record<string, unknown>) {
  let most = 0;
  for (const key of Object.keys(a)) {
    const [p, q] = [a[key], b[key]];
    if (typeof p !== 'string' || typeof q !== 'string') continue;
    if (!HEX.test(p) || !HEX.test(q)) continue;
    const [x, y] = [p, q].map((hex) => Number.parseInt(hex.slice(1), 16));
    for (const shift of [16, 8, 0]) {
      most = Math.max(
        most,
        Math.abs(((x >> shift) & 255) - ((y >> shift) & 255)),
      );
    }
  }
  return most;
}

type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
};

const isBox = (value: unknown): value is Box =>
  typeof value === 'object' &&
  value !== null &&
  ['x', 'y', 'width', 'height'].every((key) =>
    Number.isFinite((value as Record<string, unknown>)[key]),
  );

/** Where a box's middle is, in pixels of the picture. */
const middleOf = (box: Box, frame: Size): PathXY => ({
  x: (box.x + box.width / 2) * frame.width,
  y: (box.y + box.height / 2) * frame.height,
});

/** The spine's way, in pixels of the picture; null when it is no path with a length. */
function spineWalk(photo: PhotoDocument, blend: LiveBlend) {
  const step = blend.spine
    ? photo.steps.find((each) => each.id === blend.spine)
    : undefined;
  const outline = step && outlineOf(step, blend.frame);
  if (!outline) return null;
  const { frame } = blend;
  const line = outline.path
    .map((subpath) =>
      polylineOf(subpath, (point) => {
        const at = boxToImage(point, outline.box, frame);
        return { x: at.x * frame.width, y: at.y * frame.height };
      }),
    )
    .find(Boolean);
  return line ? walkLine(line) : null;
}

/** How many steps the blend makes, with the way's length (pixels) and the ends' colors. */
function countOf(
  spacing: BlendSpacing,
  length: number,
  gap: number,
  frame: Size,
): number {
  const most = (n: number) =>
    Math.max(1, Math.min(MAX_BLEND_STEPS, Math.round(n)));
  if (spacing.kind === 'steps') return most(spacing.count);
  if (spacing.kind === 'distance') {
    const every =
      (Math.max(0.1, spacing.every) / 100) *
      Math.min(frame.width, frame.height);
    return most(length / every - 1);
  }
  // Smooth Color: a step a level or so of color, or every few pixels.
  return most(Math.max(gap / 2.5, length / 4));
}

/**
 * The values of the steps a blend makes, in order, and their kind; null
 * when its ends are gone or can't blend.
 */
export function blendValues(
  photo: PhotoDocument,
  blend: LiveBlend,
): { toolId: string; values: Record<string, unknown>[] } | null {
  const a = photo.steps.find((step) => step.id === blend.from);
  const b = photo.steps.find((step) => step.id === blend.to);
  if (!a || !b || a === b) return null;
  const both = blendable(a, b, blend.frame);
  if (!both) return null;
  const { frame } = blend;
  const walk = spineWalk(photo, blend);
  const [boxA, boxB] = [both.from.placement, both.to.placement];
  const length = walk
    ? walk.length
    : isBox(boxA) && isBox(boxB)
      ? Math.hypot(
          middleOf(boxB, frame).x - middleOf(boxA, frame).x,
          middleOf(boxB, frame).y - middleOf(boxA, frame).y,
        )
      : 0;
  const count = countOf(
    blend.spacing,
    length,
    colorGap(both.from, both.to),
    frame,
  );
  const values = Array.from({ length: count }, (_, i) => {
    const t = (i + 1) / (count + 1);
    const made = blendValue(both.from, both.to, t) as Record<string, unknown>;
    const box = made.placement;
    if (!walk || !isBox(box)) return made;
    const at = walk.at(walk.length * t);
    return {
      ...made,
      placement: {
        ...box,
        x: at.x / frame.width - box.width / 2,
        y: at.y / frame.height - box.height / 2,
        ...(blend.orient === 'path'
          ? { rotation: (box.rotation ?? 0) + (at.angle * 180) / Math.PI }
          : {}),
      },
    };
  });
  return { toolId: both.toolId, values };
}

const blendsOf = (photo: Pick<PhotoDocument, 'layout'>): LiveBlend[] =>
  photo.layout?.blends ?? [];

/** The layout with the blends given (none: without them). */
function withBlends(
  photo: Pick<PhotoDocument, 'layout'>,
  blends: LiveBlend[],
): DocumentLayout {
  const { blends: _old, ...rest } = photo.layout ?? {};
  return blends.length ? { ...rest, blends } : rest;
}

/**
 * The steps with a blend's own made again from its ends: values replaced,
 * steps added after its last one or taken from the end when the count
 * changed; and the blend as it now is. Null when it can't be made.
 */
function remade(
  photo: PhotoDocument,
  blend: LiveBlend,
): { steps: Step[]; blend: LiveBlend } | null {
  const made = blendValues(photo, blend);
  const tool = made && getTool(made.toolId);
  if (!made || !tool) return null;
  const a = photo.steps.find((step) => step.id === blend.from) as Step;
  const kept = blend.steps.slice(0, made.values.length);
  const steps = photo.steps
    .filter((step) => !blend.steps.includes(step.id) || kept.includes(step.id))
    .map((step) => {
      const at = kept.indexOf(step.id);
      if (at < 0) return step;
      const values = made.values[at];
      return step.toolId === made.toolId &&
        JSON.stringify(step.values) === JSON.stringify(values)
        ? step
        : { ...step, toolId: made.toolId, values };
    });
  const added = made.values
    .slice(kept.length)
    .map((values) => toolStep(tool, values, [], a.groupId));
  if (added.length) {
    const last = kept.length ? kept[kept.length - 1] : blend.from;
    const at = steps.findIndex((step) => step.id === last);
    steps.splice(at + 1, 0, ...added);
  }
  return {
    steps,
    blend: { ...blend, steps: [...kept, ...added.map((step) => step.id)] },
  };
}

/**
 * The document after an edit with its live blends made again: each one
 * whose ends, spine or settings the edit changed, or that it made just
 * now. A blend an end or step of which went is forgotten, its steps left.
 */
export function withLiveBlends(
  before: PhotoDocument,
  after: PhotoDocument,
): PhotoDocument {
  const blends = blendsOf(after);
  if (!blends.length) return after;
  const prior = new Map(before.steps.map((step) => [step.id, step]));
  const was = new Map(blendsOf(before).map((blend) => [blend.id, blend]));
  let steps = after.steps;
  const ids = () => new Set(steps.map((step) => step.id));
  const kept: LiveBlend[] = [];
  let changed = false;
  for (const blend of blends) {
    const present = ids();
    const whole =
      present.has(blend.from) &&
      present.has(blend.to) &&
      blend.steps.every((id) => present.has(id)) &&
      (!blend.spine || present.has(blend.spine));
    if (!whole) {
      changed = true;
      continue;
    }
    const now = steps;
    const touched =
      was.get(blend.id) !== blend ||
      [blend.from, blend.to, blend.spine].some(
        (id) => id && prior.get(id) !== now.find((step) => step.id === id),
      );
    if (!touched) {
      kept.push(blend);
      continue;
    }
    const made = remade({ ...after, steps }, blend);
    if (!made) {
      changed = true;
      continue;
    }
    changed ||= made.steps !== steps || made.blend !== blend;
    steps = made.steps;
    kept.push(made.blend);
  }
  if (!changed) return after;
  const layout = withBlends(after, kept);
  const { layout: _old, ...rest } = after;
  return {
    ...rest,
    steps,
    ...(Object.keys(layout).length ? { layout } : {}),
  };
}

/**
 * Makes a live blend between steps `from` and `to`: its steps just above
 * `from` on its layer, made again whenever an end changes. One undo; the
 * new steps' ids. Null when they can't blend.
 */
export function makeLiveBlend(
  photo: PhotoDocument,
  {
    from,
    to,
    spacing,
    spine,
    orient,
    frame,
  }: {
    from: string;
    to: string;
    spacing: BlendSpacing;
    /** A path layer the steps lie along, hidden as Illustrator's spine draws nothing. */
    spine?: string;
    orient?: 'page' | 'path';
    frame: Size;
  },
): Edit<string[]> | null {
  if (
    spine &&
    photo.steps.find((step) => step.id === spine)?.toolId !== 'layer:path'
  ) {
    return null;
  }
  const blend: LiveBlend = {
    id: crypto.randomUUID(),
    from,
    to,
    steps: [],
    spacing,
    ...(spine ? { spine } : {}),
    ...(orient ? { orient } : {}),
    frame,
  };
  const steps = photo.steps.map((step) =>
    step.id === spine ? { ...step, enabled: false } : step,
  );
  const made = remade({ ...photo, steps }, blend);
  if (!made) return null;
  return {
    label: 'Blend',
    steps: made.steps,
    selection: photo.selection,
    layout: withBlends(photo, [...blendsOf(photo), made.blend]),
    result: made.blend.steps,
  };
}

/** The live blend `id`, or the one a step (an end or one it made) belongs to. */
export function liveBlendOf(
  photo: Pick<PhotoDocument, 'layout'>,
  id: string,
): LiveBlend | undefined {
  return blendsOf(photo).find(
    (blend) =>
      blend.id === id ||
      blend.from === id ||
      blend.to === id ||
      blend.steps.includes(id),
  );
}

/**
 * Changes a live blend (by its id, or a step of it): its spacing, its
 * spine (a path layer the steps lie along; null for the straight way,
 * the path hidden as Illustrator's spine draws nothing), how they turn
 * along it, or swaps its ends (Reverse Spine). One undo; the blend's
 * steps. Null when nothing changes or it can't be made.
 */
export function changeLiveBlend(
  photo: PhotoDocument,
  id: string,
  change: {
    spacing?: BlendSpacing;
    spine?: string | null;
    orient?: 'page' | 'path';
    reverse?: boolean;
  },
  frame: Size,
): Edit<string[]> | null {
  const blend = liveBlendOf(photo, id);
  if (!blend) return null;
  const spine =
    change.spine === undefined ? blend.spine : (change.spine ?? undefined);
  if (
    spine &&
    photo.steps.find((step) => step.id === spine)?.toolId !== 'layer:path'
  ) {
    return null;
  }
  const { spine: _spine, ...rest } = blend;
  const next: LiveBlend = {
    ...rest,
    ...(spine ? { spine } : {}),
    ...(change.spacing ? { spacing: change.spacing } : {}),
    ...(change.orient ? { orient: change.orient } : {}),
    ...(change.reverse ? { from: blend.to, to: blend.from } : {}),
    frame,
  };
  if (JSON.stringify(next) === JSON.stringify(blend)) return null;
  const steps = photo.steps.map((step) =>
    step.id === spine && spine !== blend.spine
      ? { ...step, enabled: false }
      : step,
  );
  const made = remade({ ...photo, steps }, next);
  if (!made) return null;
  return {
    label: 'Change blend',
    steps: made.steps,
    selection: photo.selection,
    layout: withBlends(
      photo,
      blendsOf(photo).map((each) => (each === blend ? made.blend : each)),
    ),
    result: made.blend.steps,
  };
}

/**
 * Release (the steps it made go; the ends stay) or Expand (they stay as
 * ordinary layers) a live blend, by its id or a step of it. One undo; the
 * steps it made. Null when there is no such blend.
 */
export function endLiveBlend(
  photo: PhotoDocument,
  id: string,
  how: 'release' | 'expand',
): Edit<string[]> | null {
  const blend = liveBlendOf(photo, id);
  if (!blend) return null;
  return {
    label: how === 'release' ? 'Release blend' : 'Expand blend',
    steps: how === 'release' ? withoutSteps(photo, blend.steps) : photo.steps,
    selection: photo.selection,
    layout: withBlends(
      photo,
      blendsOf(photo).filter((each) => each !== blend),
    ),
    result: blend.steps,
  };
}
