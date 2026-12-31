import {
  hashString,
  type Size,
  type Stroke,
  stableStringify,
} from '@photo/engine';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { editStepProp } from '../edits';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import {
  type HistoryState,
  type NoState,
  statePicture,
} from '../history/state-picture';
import { jobOf } from '../jobs';
import { addLayer } from '../layers/layers';
import { isStepLocked, isStepOn, zoneSpans } from '../read';
import { type Baked, type BakePlan, BITMAP_TOOL, NotKept } from './bake';

/*
 * Photoshop's History Brush: paint back the picture as it was at a moment
 * (a snapshot, an entry of the history; by default the photo as it was
 * opened). Here it is a Pixels layer on top holding that moment's whole
 * picture, drawn once on today's canvas (`statePicture`), with a brush mask:
 * it shows only where it is painted, more strokes paint more, an erasing
 * stroke takes some back, and hiding it shows the picture now. The layer
 * says what it holds (`Step.paintsBack`), so the next stroke of the same
 * goes on it.
 */

/** What is painted back: a moment, or none for the photo as opened. */
export type PaintedMoment = {
  from: HistoryState;
  /** The layers the photo's file came with. */
  opened?: HistoryState;
  /** The photo's own size. */
  source: Size;
};

/** The picture of a moment to draw, and what it is known by: the same again is the same picture. */
export function historyPicture(
  photo: PhotoDocument,
  { from, opened, source }: PaintedMoment,
): { plan: BakePlan; key: string } | { why: NoState } {
  const state = statePicture(photo, from, { source, use: 'paint', opened });
  if ('why' in state) return state;
  const { document } = state;
  const under = document.steps.map((step) => jobOf(document, step));
  const plan: BakePlan = { under, draw: [], clear: false, kept: document };
  return { plan, key: paintedKey(plan) };
}

/** What the picture a plan draws is known by. */
export const paintedKey = ({ under }: BakePlan): string =>
  hashString(stableStringify(under));

/** The layer more strokes of a picture go on: the one on top, while it holds that very picture. */
export function historyLayer(
  photo: PhotoDocument,
  key: string,
): Step | undefined {
  const [, end] = zoneSpans(photo).layer;
  const top = photo.steps[end - 1];
  return top?.paintsBack === key &&
    top.values.mask === 'brush' &&
    isStepOn(photo, top) &&
    !isStepLocked(photo, top)
    ? top
    : undefined;
}

/**
 * Strokes (0–1) painting back the picture `baked` holds: more of the layer
 * on top when that is it, else a new one. One undo; the result is its step.
 */
export function paintBack(
  photo: PhotoDocument,
  { key, baked, strokes }: { key: string; baked: Baked; strokes: Stroke[] },
  others: string[],
): Edit<string> | null {
  const label = 'History brush';
  const layer = historyLayer(photo, key);
  if (layer) {
    const all = [...(layer.values.maskStrokes as Stroke[]), ...strokes];
    const edit = editStepProp(photo, layer.id, 'layer.maskStrokes', all, {
      separate: true,
    });
    return edit && { ...edit, label, live: false, result: layer.id };
  }
  // Nothing painted yet to take back.
  if (strokes.every((stroke) => stroke.erase)) return null;
  const added = addLayer(
    { ...photo, selection: { kind: 'output' } },
    {
      toolId: BITMAP_TOOL,
      values: {
        asset: baked.assetId,
        placement: baked.placement,
        mask: 'brush',
        maskStrokes: strokes,
        // Its edge is the strokes' own, as they are seen while painted.
        maskFeather: 0,
      },
      name: label,
    },
    others,
  );
  return (
    added && {
      ...added,
      steps: added.steps.map((step) =>
        step.id === added.result ? { ...step, paintsBack: key } : step,
      ),
      label,
    }
  );
}

/**
 * The History Brush from strokes to an edit: the window draws the moment's
 * picture first (`bake`), unless the layer on top holds it already.
 */
export async function historyBrushFlow(
  photo: PhotoDocument,
  { strokes, ...moment }: PaintedMoment & { strokes: Stroke[] },
  ports: Pick<PhotoPorts, 'bake'>,
): Promise<Flow<{ stepId: string; smoothed: boolean }>> {
  if (!strokes.length) return { problem: 'nothing' };
  const picture = historyPicture(photo, moment);
  if ('why' in picture) return { problem: 'no-state', why: picture.why };
  const { key, plan } = picture;
  const held = historyLayer(photo, key);
  let baked: Baked | null;
  try {
    baked = held ? bakedIn(held, plan) : await ports.bake(plan);
  } catch (error) {
    if (error instanceof NotKept) return { problem: 'no-state', why: 'unkept' };
    throw error;
  }
  if (!baked) return { problem: 'empty' };
  const { assetId, smoothed = false } = baked;
  return guarded(
    photo,
    {},
    (now, others) => {
      const edit = paintBack(now, { key, baked, strokes }, others);
      return edit && { ...edit, result: { stepId: edit.result, smoothed } };
    },
    held ? [] : [assetId],
  );
}

const bakedIn = ({ values }: Step, plan: BakePlan): Baked => ({
  assetId: String(values.asset),
  placement: values.placement as Baked['placement'],
  plan,
});
