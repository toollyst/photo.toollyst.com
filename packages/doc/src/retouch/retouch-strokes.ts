import {
  type AreaShape,
  type PlaneEdges,
  type Stroke,
  sameData,
} from '@photo/engine';
import { maskValues } from '../area/area';
import { areaBox } from '../area/area-box';
import { USUAL_MARGIN } from '../area/area-margin';
import type { EraseBy } from '../area/area-work';
import type { FillMargin } from '../area/fill-margin';
import { sourceAsk } from '../area/find-source';
import { holeValues, stepHoles } from '../area/holes';
import { brushMargin, withStrokeMargin } from '../area/stroke-margin';
import type { PictureAspect } from '../canvas/layout';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { WHOLE } from '../mask/mask-pixels';
import { isStepLocked } from '../read';
import { covering } from './patching';
import { isHandStep, isRetouchStep, NEW_FILL } from './retouch';
import { inPixels, looksFrom } from './retouch-marks';
import {
  editTo,
  type FromPhoto,
  laidAt,
  paintRetouch,
  type StrokeKind,
  withLayer,
} from './retouch-paint';
import { placeFor, type RetouchOn, type Seen, sampleAt } from './retouch-place';

/*
 * What an agent retouches, as a hand would: strokes put on one after
 * another, each where a hand's goes, as one edit; a place erased by a box
 * or by what is selected; a fill it named made larger or smaller.
 */

/** What of the document the place of a stroke is told by. */
const retouched = (photo: PhotoDocument) => photo.steps.filter(isHandStep);

/** The layers strokes went on, and which of them found no place to copy from. */
export type PaintedStrokes = { stepIds: string[]; skipped: number[] };

/** Strokes painted one after another as one edit. One that heals and says no source finds it first, on the photo with those before it. */
export async function paintStrokesFlow(
  photo: PhotoDocument,
  {
    kind,
    strokes,
    on,
    plane,
    from,
    pinned,
    pictureAspect,
  }: {
    kind: StrokeKind;
    strokes: readonly Stroke[];
    /** What they are on, told of the photo as each is painted. */
    on: (photo: PhotoDocument) => RetouchOn;
    plane?: PlaneEdges;
    from?: FromPhoto;
    pinned?: boolean;
    pictureAspect?: PictureAspect;
  },
  ports: Pick<PhotoPorts, 'frame' | 'findSource'>,
): Promise<Flow<PaintedStrokes>> {
  const seen: Seen = { frame: ports.frame, pictureAspect };
  const paint = (now: PhotoDocument, stroke: Stroke, others: string[]) =>
    paintRetouch(
      now,
      { kind, stroke, on: on(now), plane, from, pinned },
      seen,
      others,
    );
  const after = (now: PhotoDocument, edit: Edit<unknown>): PhotoDocument => ({
    ...now,
    steps: edit.steps,
    groups: edit.groups ?? now.groups,
  });

  const ready: Stroke[] = [];
  const skipped: number[] = [];
  let doc = photo;
  for (const [index, stroke] of strokes.entries()) {
    const found =
      kind === 'heal' && !stroke.from
        ? await ports.findSource(sourceAsk(doc, { stroke, on: on(doc) }, seen))
        : {};
    const next = found && { ...stroke, ...found };
    const edit = next && paint(doc, next, []);
    if (!next || !edit) {
      skipped.push(index);
      continue;
    }
    ready.push(next);
    doc = after(doc, edit);
  }
  if (!ready.length) return { problem: 'nothing' };
  return guarded(photo, { also: retouched }, (now, others) => {
    let made = now;
    let label = '';
    const stepIds = new Set<string>();
    for (const stroke of ready) {
      const edit = paint(made, stroke, others);
      if (!edit) return null;
      label ||= edit.label;
      stepIds.add(edit.result.stepId);
      made = after(made, edit);
    }
    return editTo(now, made, {
      label,
      result: { stepIds: [...stepIds], skipped },
    });
  });
}

/** What a place covers taken away and filled from round it, with a selection's margin, on a layer of its own. The result is its layer. */
export function eraseShape(
  photo: PhotoDocument,
  { shape, on, fill }: { shape: AreaShape; on: RetouchOn; fill: EraseBy },
  seen: Seen,
  others: string[],
): Edit<string> | null {
  if (on.held) return null;
  const from = withLayer(photo, on);
  const area = covering(shape, USUAL_MARGIN);
  const box = inPixels(areaBox(area, seen.frame) ?? WHOLE, seen.frame);
  const marks = {
    painted: [box],
    reads: [looksFrom(box, seen.frame)],
    ...(fill === 'texture' ? { always: true as const } : {}),
  };
  const place = placeFor(from, on, marks, seen);
  const made = laidAt(
    from,
    place,
    {
      toolId: 'layer:inpaint',
      values: {
        ...NEW_FILL,
        fill,
        sample: sampleAt(from, place),
        ...maskValues({ kind: 'area', area }),
      },
    },
    others,
  );
  return made && editTo(photo, made.photo, { label: 'Erase', result: made.id });
}

/** A fill's holes, or a patch's place, painted larger, or taken back where strokes go (`back`). Null when it isn't one, or is locked. */
export function paintHoles(
  photo: PhotoDocument,
  stepId: string,
  {
    strokes,
    margin,
    back,
  }: {
    strokes: readonly Pick<Stroke, 'size' | 'points' | 'pressure'>[];
    margin: FillMargin;
    back: boolean;
  },
): Edit<string> | null {
  const step = photo.steps.find(({ id }) => id === stepId);
  const mask = step && isRetouchStep(step) ? stepHoles(step) : null;
  if (!step || !mask || !strokes.length || isStepLocked(photo, step)) {
    return null;
  }
  const added = strokes.map((stroke): Stroke => {
    const { size, points, pressure } = stroke;
    const plain = { size, points, ...(pressure ? { pressure } : {}) };
    return back
      ? { ...plain, erase: true }
      : withStrokeMargin(
          plain,
          margin === 'brush' ? brushMargin(size) : margin,
        );
  });
  const values = {
    ...step.values,
    ...holeValues({ ...mask, strokes: [...mask.strokes, ...added] }),
  };
  if (sameData(values, step.values)) return null;
  return editTo(
    photo,
    {
      ...photo,
      steps: photo.steps.map((each) =>
        each === step ? { ...step, values } : each,
      ),
    },
    { label: back ? 'Take back retouching' : 'Erase', result: stepId },
  );
}
