import type { Placement, Size } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { BITMAP_TOOL } from '../retouch/bake';
import { mapped } from './relinked';

/** An asset read from its file again: what it was, and what it is now. */
export type AnewAsset = { from: string; to: string; was?: Size; now: Size };

/** A box as wide as it was, its middle where it was, as tall as the picture is now; stretched as it was. */
function boxNow(
  box: Placement,
  { was, now }: AnewAsset,
  frame: Size,
): Placement {
  const shape = now.width / now.height;
  const before = was ? was.width / was.height : shape;
  if (Math.abs(shape / before - 1) < 1e-3) return box;
  const wide = box.width * frame.width;
  const stretched = wide / (box.height * frame.height) / before;
  const height = wide / (stretched * shape) / frame.height;
  return { ...box, y: box.y + (box.height - height) / 2, height };
}

/**
 * Photoshop's Update Modified Content: what draws pictures of a file that
 * was changed elsewhere draws them as they are now, where they were, as
 * wide, and masked, styled and mixed as they were. Locked layers too: the
 * file changed, not they. The result is the steps changed; null for none.
 */
export function readAnew(
  photo: PhotoDocument,
  assets: readonly AnewAsset[],
  frame: Size,
): Edit<string[]> | null {
  const ids = new Map(assets.map(({ from, to }) => [from, to]));
  const changed: string[] = [];
  const steps = photo.steps.map((step): Step => {
    const text = JSON.stringify(step.values);
    if (!assets.some(({ from }) => text.includes(from))) return step;
    changed.push(step.id);
    const values = mapped(step.values, ids);
    const own = assets.find(({ from }) => from === step.values.asset);
    return {
      ...step,
      values:
        own && step.toolId === BITMAP_TOOL
          ? {
              ...values,
              placement: boxNow(values.placement as Placement, own, frame),
            }
          : values,
    };
  });
  if (!changed.length) return null;
  return {
    label: 'Read changed files again',
    steps,
    selection: photo.selection,
    overLocks: true,
    result: changed,
  };
}
