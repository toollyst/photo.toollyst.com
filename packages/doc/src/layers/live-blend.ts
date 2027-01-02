// Illustrator's Blend as a live object: the steps between two shapes,
// paths or texts are made again whenever either end (or its spine)
// changes, so moving, recoloring or reshaping an end eases everything
// between. The blend is kept in the layout (which ends, which steps it
// made, its spacing and spine); the steps it made are ordinary layers, so
// drawing, files and reading know nothing of it. Each settle makes them
// again from the ends; deleting an end or one of its steps, or Expand,
// leaves the steps as they are and forgets the blend.

import {
  type PathWalk,
  type PathXY,
  polylineOf,
  type Size,
  walkLine,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { DocumentLayout, PhotoDocument, Step } from '../document';
import { type Edit, toolStep, withoutSteps } from '../edit';
import { stepWalk } from '../vector/paths';
import { blendable, blendValue, MAX_BLEND_STEPS } from './blend';
import {
  type BlendPace,
  fastest,
  keptPace,
  pacedBy,
  turnedPace,
} from './blend-pace';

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
  /** How its steps gather at either end, what isn't even: by where they are, their shape, their colors. */
  pace?: BlendPace;
  /** What is even between them is the gaps to be seen, not how far their middles are apart. */
  gaps?: true;
  /** The picture's size when it was made, for the ends' outlines. */
  frame: Size;
};

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

/** The most any one channel of the ends' colors differs, 0–255. */
function colorGap(a: Record<string, unknown>, b: Record<string, unknown>) {
  let most = 0;
  for (const key of Object.keys(a)) {
    const [p, q] = [a[key], b[key]];
    if (typeof p !== 'string' || typeof q !== 'string') continue;
    if (!HEX.test(p) || !HEX.test(q)) continue;
    const [x, y] = [p, q].map((hex) => Number.parseInt(hex.slice(1, 7), 16));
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

/** How many steps the blend makes, with the way's length (pixels) and the ends' colors. */
function countOf(
  spacing: BlendSpacing,
  length: number,
  gap: number,
  frame: Size,
  pace: BlendPace = {},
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
  // Smooth Color: a step a level or so of color, or every few pixels, where
  // they are the farthest apart too.
  return most(
    Math.max(
      (gap / 2.5) * fastest(pace.color),
      (length / 4) * fastest(pace.place),
    ),
  );
}

/** How far it is from a thing's middle to its edge toward `angle`, in pixels. */
function reachOf(
  values: Record<string, unknown>,
  angle: number,
  frame: Size,
): number {
  const box = values.placement;
  if (!isBox(box)) return 0;
  const turned = angle - ((box.rotation ?? 0) * Math.PI) / 180;
  const across = Math.abs(Math.cos(turned)) / (box.width * frame.width);
  const down = Math.abs(Math.sin(turned)) / (box.height * frame.height);
  return (
    0.5 /
    (values.shape === 'ellipse'
      ? Math.hypot(across, down)
      : Math.max(across, down))
  );
}

/**
 * How far along the way (0–1) things of these reaches are, the ends' first
 * and last, so that the gaps between them are as the pace has them. As
 * their middles go when there is no room for that.
 */
function byGaps(
  reaches: readonly number[],
  length: number,
  shares: readonly number[],
): readonly number[] {
  const last = reaches.length - 1;
  const taken = reaches.reduce((sum, r) => sum + 2 * r, 0);
  const free = length - (taken - reaches[0] - reaches[last]);
  let at = 0;
  const out = [0];
  for (let i = 1; i <= last; i++) {
    const by = reaches[i - 1] + reaches[i] + free * (shares[i] - shares[i - 1]);
    if (by < 0) return shares;
    at += by;
    out.push(at / length);
  }
  return out;
}

/** The way a blend's steps go, in pixels of its picture: along its line, or straight. */
export function blendWay(
  photo: Pick<PhotoDocument, 'steps'>,
  blend: LiveBlend,
): PathWalk | null {
  const { frame, spine } = blend;
  const line = spine ? stepWalk(photo, spine, frame) : null;
  if (line) return line;
  const [a, b] = [blend.from, blend.to].map(
    (id) => photo.steps.find((step) => step.id === id)?.values.placement,
  );
  if (!isBox(a) || !isBox(b)) return null;
  const straight = polylineOf({
    closed: false,
    points: [a, b].map((box) => ({
      ...middleOf(box, frame),
      in: null,
      out: null,
    })),
  });
  return straight && walkLine(straight);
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
  const way = blendWay(photo, blend);
  const walk = blend.spine ? way : null;
  const length = way?.length ?? 0;
  const { pace } = blend;
  const count = countOf(
    blend.spacing,
    length,
    colorGap(both.from, both.to),
    frame,
    pace,
  );
  const goes = {
    place: pacedBy(pace?.place),
    shape: pacedBy(pace?.shape),
    color: pacedBy(pace?.color),
  };
  const stepAt = (t: number, place: number) =>
    blendValue(both.from, both.to, {
      place,
      shape: goes.shape(t),
      color: goes.color(t),
    }) as Record<string, unknown>;
  const shares = Array.from({ length: count + 2 }, (_, i) =>
    goes.place(i / (count + 1)),
  );
  const places =
    blend.gaps && way && length
      ? byGaps(
          shares.map((share, i) =>
            reachOf(
              stepAt(i / (count + 1), share),
              // Turned with the line, it goes the way it always does.
              walk && blend.orient === 'path'
                ? 0
                : way.at(length * share).angle,
              frame,
            ),
          ),
          length,
          shares,
        )
      : shares;
  const values = Array.from({ length: count }, (_, i) => {
    const place = places[i + 1];
    const made = stepAt((i + 1) / (count + 1), place);
    const box = made.placement;
    if (!walk || !isBox(box)) return made;
    const at = walk.at(walk.length * place);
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
  // The steps by id, made again only when a blend remade them: one pass for
  // all the blends of a document of thousands of layers.
  let byId = new Map(steps.map((step) => [step.id, step]));
  const kept: LiveBlend[] = [];
  let changed = false;
  for (const blend of blends) {
    const whole =
      byId.has(blend.from) &&
      byId.has(blend.to) &&
      blend.steps.every((id) => byId.has(id)) &&
      (!blend.spine || byId.has(blend.spine));
    if (!whole) {
      changed = true;
      continue;
    }
    const touched =
      was.get(blend.id) !== blend ||
      [blend.from, blend.to, blend.spine].some(
        (id) => id && prior.get(id) !== byId.get(id),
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
    if (made.steps !== steps) {
      byId = new Map(made.steps.map((step) => [step.id, step]));
    }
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

const pacedAs = (pace: BlendPace = {}): Pick<LiveBlend, 'pace'> => {
  const kept = keptPace(pace);
  return kept ? { pace: kept } : {};
};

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
    pace,
    gaps,
    frame,
  }: {
    from: string;
    to: string;
    spacing: BlendSpacing;
    /** A path layer the steps lie along, hidden as Illustrator's spine draws nothing. */
    spine?: string;
    orient?: 'page' | 'path';
    pace?: BlendPace;
    gaps?: boolean;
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
    ...pacedAs(pace),
    ...(gaps ? { gaps } : {}),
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
 * along it, how its steps gather, or swaps its ends (Reverse Spine). One undo; the blend's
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
    /** What it says of a part takes that part's place; the others stay. */
    pace?: BlendPace;
    gaps?: boolean;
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
  const { spine: _spine, pace: was, gaps: _gaps, ...rest } = blend;
  const pace = { ...was, ...change.pace };
  const next: LiveBlend = {
    ...rest,
    ...(spine ? { spine } : {}),
    ...(change.spacing ? { spacing: change.spacing } : {}),
    ...(change.orient ? { orient: change.orient } : {}),
    ...(change.reverse ? { from: blend.to, to: blend.from } : {}),
    ...pacedAs(change.reverse ? turnedPace(pace) : pace),
    ...((change.gaps ?? blend.gaps) ? { gaps: true as const } : {}),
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
