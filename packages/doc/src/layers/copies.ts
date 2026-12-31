import {
  boxToImage,
  FULL_PLACEMENT,
  getLayerSpec,
  layerKindOf,
  mapPath,
  type Placement,
  pathExtent,
  type Rect,
  type Size,
} from '@photo/engine';
import { placedItem } from '../canvas/layout';
import type { PhotoDocument, Step } from '../document';
import { BOARD_TOOL, groupSteps, isStepOn } from '../read';
import { outlineOf } from '../vector/paths';
import { turnedBounds, unionOf } from './transform';

/*
 * A linked copy (the `instance` layer) keeps its original's box beside its
 * own: what is in the one is drawn in the other. When the original grows,
 * turns or leans, each settle has its copies do so where they are; moved,
 * it moves none of them.
 */

const INSTANCE_TOOL = 'layer:instance';

/**
 * The box of what a copy is of, a step or a layer with what is on it, shown
 * or not: one thing's own box with its turn, several's upright one. The
 * whole picture when it draws in none (a brush's strokes, an effect); null
 * when it is gone.
 */
export function originalBox(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  of: string,
  frame: Size,
): Placement | null {
  const steps = (
    photo.groups[of]
      ? groupSteps(photo, of)
      : photo.steps.filter(({ id }) => id === of)
  ).filter(({ toolId }) => toolId !== BOARD_TOOL);
  if (!steps.length) return null;
  return aroundAll(photo, steps.filter(holds), frame);
}

/** Whether a step puts something there, not a change to what is. */
const holds = ({ toolId }: Step) => {
  const kind = layerKindOf(toolId);
  return !!kind && getLayerSpec(kind)?.content === true;
};

function aroundAll(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  steps: readonly Step[],
  frame: Size,
): Placement {
  const boxes = steps.map((step) => placedItem(photo, step, frame)?.box);
  if (boxes.length < 2) return boxes[0] ?? FULL_PLACEMENT;
  if (boxes.some((box) => !box)) return FULL_PLACEMENT;
  const around = unionOf(
    boxes.flatMap((box) => (box ? [turnedBounds(box, frame)] : [])),
  );
  return around ? { ...around, rotation: 0 } : FULL_PLACEMENT;
}

/**
 * Where what is on a layer shows, upright, in pixels of `frame`: a shape's
 * or a path's own outline with its line, not the box it is in. What an
 * effect on that layer goes by (its copies side by side).
 */
export function artworkBox(
  photo: Pick<PhotoDocument, 'steps' | 'groups' | 'layout'>,
  groupId: string,
  frame: Size,
): Rect | null {
  const rects = groupSteps(photo, groupId)
    .filter((step) => holds(step) && isStepOn(photo, step))
    .flatMap((step): Rect[] => {
      const outline = outlineOf(step, frame);
      if (outline) {
        const path = mapPath(outline.path, (point) => {
          const at = boxToImage(point, outline.box, frame);
          return { x: at.x * frame.width, y: at.y * frame.height };
        });
        const { x, y, width, height } = pathExtent(path);
        const line =
          ((Number(outline.props.strokeWidth) || 0) / 200) *
          Math.min(frame.width, frame.height);
        return [
          {
            x: x - line,
            y: y - line,
            width: width + 2 * line,
            height: height + 2 * line,
          },
        ];
      }
      const box = placedItem(photo, step, frame)?.box;
      if (!box) return [];
      const at = turnedBounds(box, frame);
      return [
        {
          x: at.x * frame.width,
          y: at.y * frame.height,
          width: at.width * frame.width,
          height: at.height * frame.height,
        },
      ];
    });
  return unionOf(rects);
}

/** The picture an instance's boxes were measured on: only its shape matters. */
const frameOf = (step: Step): Size | null => {
  const aspect = Number(step.values.aspect) || 0;
  return step.toolId === INSTANCE_TOOL && aspect > 0
    ? { width: 1000 * aspect, height: 1000 }
    : null;
};

const round = (n: number) => Math.round(n * 1e7) / 1e7;

/** A copy's box as its original's went from `was` to `now`: about its own middle. */
function grown(box: Placement, was: Placement, now: Placement): Placement {
  // Only moved: its copies stay.
  if (same({ ...was, x: now.x, y: now.y }, now)) return box;
  const width = box.width * (now.width / was.width || 1);
  const height = box.height * (now.height / was.height || 1);
  const slant = (key: 'skewX' | 'skewY') => {
    const by = (now[key] ?? 0) - (was[key] ?? 0);
    return by ? { [key]: (box[key] ?? 0) + by } : {};
  };
  const mirror = (key: 'flipX' | 'flipY') =>
    !!now[key] !== !!was[key] ? { [key]: !box[key] } : {};
  return {
    ...box,
    x: round(box.x + (box.width - width) / 2),
    y: round(box.y + (box.height - height) / 2),
    width: round(width),
    height: round(height),
    rotation: round(box.rotation + now.rotation - was.rotation),
    ...slant('skewX'),
    ...slant('skewY'),
    ...mirror('flipX'),
    ...mirror('flipY'),
  };
}

const same = (a: Placement, b: Placement) =>
  JSON.stringify(a) === JSON.stringify(b);

/** What each original was and is, worked out once however many copies it has; null when it is as it was. */
function changes(before: PhotoDocument, photo: PhotoDocument) {
  const known = new Map<string, { was: Placement; now: Placement } | null>();
  const old = new Set(before.steps);
  return (of: string, frame: Size) => {
    const key = `${of} ${frame.width}`;
    let change = known.get(key);
    if (change === undefined) {
      const steps = photo.groups[of]
        ? groupSteps(photo, of)
        : photo.steps.filter(({ id }) => id === of);
      const was =
        steps.every((step) => old.has(step)) && before.groups === photo.groups
          ? null
          : originalBox(before, of, frame);
      const now = was && originalBox(photo, of, frame);
      change = was && now && !same(was, now) ? { was, now } : null;
      known.set(key, change);
    }
    return change;
  };
}

/** The document with every linked copy as its original has become. */
export function withCopies(
  before: PhotoDocument,
  photo: PhotoDocument,
): PhotoDocument {
  if (before.steps === photo.steps) return photo;
  const changeOf = changes(before, photo);
  let changed = false;
  const steps = photo.steps.map((step) => {
    const frame = frameOf(step);
    if (!frame) return step;
    const change = changeOf(String(step.values.of ?? ''), frame);
    if (!change) return step;
    const { was, now } = change;
    changed = true;
    return {
      ...step,
      values: {
        ...step.values,
        source: now,
        placement: grown(step.values.placement as Placement, was, now),
      },
    };
  });
  return changed ? { ...photo, steps } : photo;
}
