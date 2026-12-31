import { type Size, sameData } from '@photo/engine';
import { pictureOn } from '../area/picture-on';
import type { PhotoDocument, Step } from '../document';
import { layerCanvas } from '../layers/layer-canvas';
import { CROP_TOOL, placeInCanvas, TURN_TOOL } from '../photo/photo-side';
import { isStepOn, zoneSpans } from '../read';
import { type CropFrame, cropOf, cropStep, straightenTo } from './crop';
import { settleOn } from './reframe';
import { NOT_TURNED, turnOf } from './turn';

/*
 * What a crop's frame is put on while it is set: the photo as it is turned
 * and leveled, nothing cut off. From its canvas steps alone, so it is known
 * at each move of a hand; the pictures drawn there are the photo's own
 * (`pictureOn`).
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

export type CropGround = {
  /** The canvas steps of that picture. */
  on: Steps;
  /** How large it is, in pixels; null while only drawing tells it. */
  size: Size | null;
  /** The frame on it. */
  frame: CropFrame;
  /** It is the photo as it is: nothing is cut off. */
  plain: boolean;
};

const NOTHING = { kind: 'source' } as const;

/** The photo's canvas alone, straightened to `angle` when that is under a hand. */
function canvasOf(
  photo: Steps,
  source: Size,
  angle: number | null,
): PhotoDocument {
  const [start, end] = zoneSpans(photo).canvas;
  const canvas: PhotoDocument = {
    steps: photo.steps.slice(start, end),
    groups: photo.groups,
    selection: NOTHING,
  };
  const leaned = angle === null ? null : straightenTo(canvas, { angle });
  return leaned ? settleOn(canvas, leaned, source) : canvas;
}

/** Where the crop's frame goes; `angle` in place of the photo's own while its ruler is dragged. `source` and `drawn` as in `layerCanvas`. */
export function cropGround(
  photo: Steps,
  source: Size,
  angle: number | null = null,
  drawn?: (step: Step) => Size | null,
): CropGround {
  const canvas = canvasOf(photo, source, angle);
  const crop = cropStep(canvas);
  // Where it is, or would go: what trims, frames or sizes what it leaves is
  // over that.
  const from = crop
    ? canvas.steps.indexOf(crop)
    : placeInCanvas(canvas.steps, CROP_TOOL);
  const on: Steps = {
    groups: canvas.groups,
    steps: canvas.steps.map((step, index) =>
      index < from || !step.enabled ? step : { ...step, enabled: false },
    ),
  };
  const place = pictureOn(canvas, on, source, drawn);
  return {
    on,
    size: layerCanvas(on, source, drawn),
    frame: cropOf(canvas),
    plain:
      !!place &&
      sameData(place.map, [1, 0, 0, 1, 0, 0]) &&
      sameData(place.from, place.to),
  };
}

/** What a step draws, whatever it is called; null for one that leaves the picture as it is. */
function drawing(step: Step) {
  const { toolId, values, groupId } = step;
  if (toolId === TURN_TOOL) {
    const turn = turnOf({
      steps: [{ ...step, groupId: undefined }],
      groups: {},
    });
    if (sameData(turn, NOT_TURNED)) return null;
  }
  return { toolId, values, groupId };
}

/** Numbers as near as this are the same place, once it was moved there and back: far under a pixel of what a screen shows. */
const AS_NEAR = 1e-5;

/** Whether two values are the same but for how near numbers are kept. */
function isNear(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= AS_NEAR * Math.max(1, Math.abs(a));
  }
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const [mine, others] = [a, b] as Record<string, unknown>[];
  const keys = Object.keys(mine);
  return (
    keys.length === Object.keys(others).length &&
    keys.every((key) => isNear(mine[key], others[key]))
  );
}

/** Whether two documents of a photo draw the same picture: what is hidden, and a turn by nothing, aside. */
export function sameDrawn(a: Steps, b: Steps): boolean {
  if (a.steps === b.steps && a.groups === b.groups) return true;
  const drawn = (photo: Steps) =>
    photo.steps.flatMap((step) =>
      isStepOn(photo, step) ? (drawing(step) ?? []) : [],
    );
  return isNear(drawn(a), drawn(b));
}
