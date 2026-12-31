import {
  layerDrawnOutline,
  layerKindOf,
  mapPath,
  type Outline,
  outlinesAt,
  overlapAt,
  type PathData,
  type PathXY,
} from '@photo/engine';

import type { PhotoDocument, Step } from './document';
import { type Edit, withoutSteps } from './edit';
import { insertStep } from './edits';
import { guarded } from './flow-reads';
import type { Flow, PhotoPorts } from './flows';
import { INSTANCE_TOOL } from './layers/instance';
import { isStepLocked, isStepOn } from './read';
import { propsOf } from './vector/paths';

/*
 * Illustrator's Intertwine: where two shapes or paths cross, the one under
 * shows in front. Nothing new is stored: a live copy of it (an instance, so
 * it follows the original) right above the other, cut by a vector mask to
 * that crossing, every part a layer to open by hand.
 */

/** An Intertwine copy: an instance of a step, cut by a vector mask. */
const isCopy = (step: Step) =>
  step.toolId === INSTANCE_TOOL &&
  step.values.mask === 'path' &&
  Array.isArray(step.values.maskPath);

/**
 * At `at` (0–1 of the picture), the topmost two shown, unlocked shapes or
 * paths among `ids` (all when null) that draw there, fill or stroke: the
 * one under shows in front of the one over where they cross there.
 * Done there already, the copy goes and the one over is in front again.
 * One undo; the result is the copy's step id, null when one went.
 * `nothing` when fewer than two draw there.
 */
export async function intertwineFlow(
  photo: PhotoDocument,
  at: PathXY,
  ports: Pick<PhotoPorts, 'frame' | 'paper'>,
  ids: readonly string[] | null = null,
): Promise<Flow<string | null>> {
  const { frame } = ports;
  const paper = await ports.paper();
  const point = { x: at.x * frame.width, y: at.y * frame.height };
  const toFrame = (path: PathData) =>
    mapPath(path, (each) => ({
      x: each.x * frame.width,
      y: each.y * frame.height,
    }));
  // Done here before: the topmost copy whose crossing holds the point.
  const copies = photo.steps.filter(
    (step) => isCopy(step) && !isStepLocked(photo, step),
  );
  const held = outlinesAt(
    paper,
    copies.map(
      (step): Outline => ({
        path: toFrame(step.values.maskPath as PathData),
        fillRule: 'nonzero',
      }),
    ),
    point,
  );
  const undone = copies[held[held.length - 1]];
  if (undone) {
    return guarded(photo, { steps: [undone.id] }, (now) =>
      now.steps.some((step) => step.id === undone.id)
        ? {
            label: 'Intertwine',
            steps: withoutSteps(now, [undone.id]),
            selection: now.selection,
            result: null,
          }
        : null,
    );
  }
  const wanted = ids ? new Set(ids) : null;
  const drawn: { step: Step; outline: Outline }[] = [];
  for (const step of photo.steps) {
    if (wanted && !wanted.has(step.id) && !wanted.has(step.groupId ?? '')) {
      continue;
    }
    if (!isStepOn(photo, step) || isStepLocked(photo, step)) continue;
    const kind = layerKindOf(step.toolId);
    const props = propsOf(step);
    if (!kind || !props) continue;
    const path = layerDrawnOutline(paper, kind, props, frame);
    if (path) drawn.push({ step, outline: { path, fillRule: 'nonzero' } });
  }
  const there = outlinesAt(
    paper,
    drawn.map(({ outline }) => outline),
    point,
  );
  if (there.length < 2) return { problem: 'nothing' };
  const over = drawn[there[there.length - 1]];
  const under = drawn[there[there.length - 2]];
  const crossing = overlapAt(paper, under.outline, over.outline, point);
  if (!crossing) return { problem: 'nothing' };
  const maskPath = mapPath(crossing, (each) => ({
    x: each.x / frame.width,
    y: each.y / frame.height,
  }));
  return guarded(
    photo,
    { steps: [under.step.id, over.step.id] },
    (now): Edit<string | null> | null => {
      const index = now.steps.findIndex((step) => step.id === over.step.id);
      const above = now.steps[index];
      if (!above || !now.steps.some((step) => step.id === under.step.id)) {
        return null;
      }
      const made = insertStep(now, {
        toolId: INSTANCE_TOOL,
        index: index + 1,
        ...(above.groupId ? { into: above.groupId } : {}),
        values: {
          of: under.step.id,
          mask: 'path',
          maskPath,
          maskFeather: 0,
        },
        others: [],
      });
      return made && { ...made, label: 'Intertwine' };
    },
  );
}
