import { type PixelBox, type Size, sameData } from '@photo/engine';

import { shownBox } from '../area/area-box';
import { overRetouched, photoIndex } from '../area/area-uses';
import type { PictureAspect } from '../canvas/layout';
import type { PhotoDocument, Step } from '../document';
import { laidOnShown, outerMove } from '../layers/board-move';
import { isPicture, isThing } from '../layers/draws';
import { layerName } from '../layers/layer-name';
import { isHeld } from '../layers/locks';
import { isThingStep } from '../layers/thing-step';
import {
  BOARD_TOOL,
  boardOf,
  groupChain,
  groupSpan,
  inGroup,
  isStepLocked,
  isStepOn,
  ownStepOf,
  selectedThing,
  stepIndex,
  zoneSpans,
} from '../read';
import { stepLayers } from '../step-layers';
import { type HandKind, isHandStep } from './retouch';
import {
  anyMeet,
  boxesMeet,
  inPixels,
  type Marks,
  marksOf,
} from './retouch-marks';

/*
 * What a retouching stroke is on, and where in the document it goes: the
 * one place this is worked out, for the line that says so before anything
 * is painted, the tools and the agent alike.
 *
 * It is on the photo, under every correction; on the picture selected, on
 * that one's own layer; or over all that shows. One rule changes that: a
 * stroke tangled with a retouching layer over its place goes right over
 * that one. Two are tangled when one paints on the other's place, or reads
 * the picture where the other paints; else either order draws the same.
 */

/** What the strokes are aimed at: told by what is selected, or as the person chose. */
export type RetouchAim = 'auto' | 'photo' | 'layer' | 'top';

export type RetouchOn = {
  /**
   * `photo`: the photo, under all that corrects it. `layer`: one picture
   * laid on it. `top`: all that shows. `over`: right over the retouching
   * layer picked, which is on none of these.
   */
  on: 'photo' | 'layer' | 'top' | 'over';
  /** The picture's or the retouching layer's name, as the list calls it; null for the others. */
  name: string | null;
  /** The picture, or the retouching layer it goes over. */
  stepId: string | null;
  /** Why nothing can be painted there. */
  held?: 'locked' | 'hidden';
};

function onPicture(photo: PhotoDocument, step: Step): RetouchOn {
  const held = isHeld(photo, step, 'content')
    ? 'locked'
    : !isStepOn(photo, step)
      ? 'hidden'
      : undefined;
  return {
    on: 'layer',
    name: layerName(photo, step),
    stepId: step.id,
    ...(held ? { held } : {}),
  };
}

/** The picture a retouching layer is on a layer with, topmost under it; null for one on none. */
function pictureUnder(photo: PhotoDocument, step: Step): Step | null {
  const board = boardOf(photo, step);
  if (!board || board.adjusts) return null;
  const at = stepIndex(photo, step.id);
  return (
    photo.steps
      .slice(0, at)
      .findLast(
        (each) =>
          (each.groupId === board.id ||
            (step.onShown && inGroup(photo, each, board.id))) &&
          isPictureStep(photo, each),
      ) ?? null
  );
}

const isPictureStep = (photo: PhotoDocument, step: Step) =>
  step.toolId !== BOARD_TOOL && isPicture(photo, step);

/** The first of the retouching layers that follow one another up to `index`, on the same layer. */
function runStart(photo: PhotoDocument, index: number, groupId?: string) {
  const { steps } = photo;
  let at = index;
  while (
    at > 0 &&
    steps[at - 1].groupId === groupId &&
    isHandStep(steps[at - 1])
  ) {
    at--;
  }
  return at;
}

/**
 * What strokes are on. `blank`: there is no photo under the layers
 * (`hasBlankBottom`), so what shows is all there is.
 */
export function retouchOn(
  photo: PhotoDocument,
  { aim = 'auto', blank = false }: { aim?: RetouchAim; blank?: boolean } = {},
): RetouchOn {
  const top: RetouchOn = { on: 'top', name: null, stepId: null };
  const whole: RetouchOn = blank
    ? top
    : { on: 'photo', name: null, stepId: null };
  if (aim === 'top') return top;
  if (aim === 'photo') return whole;
  const step = selectedThing(photo);
  if (!step) return whole;
  if (isPicture(photo, step)) return onPicture(photo, step);
  if (aim === 'layer' || !isHandStep(step)) return whole;
  const picture = pictureUnder(photo, step);
  if (picture) return onPicture(photo, picture);
  if (step.groupId) {
    return { on: 'over', name: layerName(photo, step), stepId: step.id };
  }
  const at = stepIndex(photo, step.id);
  const end = overRetouched(photo, at);
  if (!blank && end === photoIndex(photo)) return whole;
  if (end === zoneSpans(photo).layer[1]) return top;
  return { on: 'over', name: layerName(photo, step), stepId: step.id };
}

/** Where a stroke goes: right over the step before `index`, on that layer (none when left out). */
export type Place = { index: number; groupId?: string };

/** The topmost picture a layer has, or the picture itself. */
function pictureIn(photo: PhotoDocument, step: Step): Step {
  if (step.toolId !== BOARD_TOOL || !step.groupId) return step;
  return (
    photo.steps.findLast(
      (each) => each.groupId === step.groupId && isPictureStep(photo, each),
    ) ?? step
  );
}

/** Where strokes go when nothing over their place is tangled with them, and where the retouching there starts. */
export function strokesPlace(
  photo: PhotoDocument,
  { on, stepId }: RetouchOn,
): Place & { start: number } {
  const step = photo.steps.find(({ id }) => id === stepId);
  const at = (index: number, groupId?: string) => ({
    index,
    start: runStart(photo, index, groupId),
    ...(groupId ? { groupId } : {}),
  });
  if (on === 'layer' && step) {
    const picture = pictureIn(photo, step);
    // On a layer that moves its picture, over all of that as it shows.
    const moved = outerMove(photo, picture.groupId);
    const span = moved && groupSpan(photo, moved);
    if (span) return at(span.end + 1, moved);
    const { groupId } = picture;
    const from = stepIndex(photo, picture.id) + 1;
    return at(overRetouched(photo, from, groupId), groupId);
  }
  if (on === 'over' && step) {
    const { groupId } = step;
    return at(
      overRetouched(photo, stepIndex(photo, step.id) + 1, groupId),
      groupId,
    );
  }
  return at(on === 'photo' ? photoIndex(photo) : zoneSpans(photo).layer[1]);
}

/** What a layer's retouching reads: that layer alone where a picture is on it, else all under it. */
export function sampleAt(
  photo: PhotoDocument,
  { groupId }: Place,
): 'all' | 'layer' {
  if (!groupId || photo.groups[groupId]?.adjusts) return 'all';
  if (laidOnShown(photo, groupId)) return 'layer';
  return photo.steps.some(
    (step) => step.groupId === groupId && isThingStep(step),
  )
    ? 'layer'
    : 'all';
}

/** Laid all over the photo: hiding a part of one hides nothing anyone looks at. */
const FILLS: ReadonlySet<string> = new Set([
  'layer:fill',
  'layer:gradient',
  'layer:pattern',
]);

/** Where the outermost layer a step is on begins; null for one on none. */
function layerStart(photo: PhotoDocument, step: Step): number | null {
  const outermost = groupChain(photo.groups, step.groupId).at(-1);
  return outermost ? (groupSpan(photo, outermost)?.start ?? null) : null;
}

/** Where each thing laid from step `from` up to `to` begins, that shows where `painted` is. */
export function laidOver(
  photo: PhotoDocument,
  [from, to]: readonly [number, number],
  painted: readonly PixelBox[],
  { frame, pictureAspect }: Seen,
): number[] {
  return photo.steps.slice(from, to).flatMap((step, i) => {
    if (step.toolId === BOARD_TOOL || FILLS.has(step.toolId)) return [];
    if (!isThing(photo, step) || !isStepOn(photo, step)) return [];
    const box = shownBox(photo, step, frame, pictureAspect);
    if (!box || !painted.some((each) => boxesMeet(each, inPixels(box, frame))))
      return [];
    return [layerStart(photo, step) ?? from + i];
  });
}

/** The boxes, in the photo's pixels, of what shows over `place`: a text, a picture. A stroke put there goes under them. */
export function thingsOver(
  photo: PhotoDocument,
  { index, groupId }: Place,
  { frame, pictureAspect }: Seen,
): PixelBox[] {
  return photo.steps.slice(index).flatMap((step) => {
    if (step.toolId === BOARD_TOOL || FILLS.has(step.toolId)) return [];
    if (step.groupId && step.groupId === groupId) return [];
    if (!isThing(photo, step) || !isStepOn(photo, step)) return [];
    const box = shownBox(photo, step, frame, pictureAspect);
    return box ? [inPixels(box, frame)] : [];
  });
}

/** What of the window the place of a stroke is told with. */
export type Seen = { frame: Size; pictureAspect?: PictureAspect };

/** How much of `boxes` `on` covers, by their size: 0–1. */
function coveredBy(
  boxes: readonly PixelBox[],
  on: readonly PixelBox[],
): number {
  const size = (box: PixelBox) => box.width * box.height;
  const all = boxes.reduce((sum, box) => sum + size(box), 0);
  const over = boxes.reduce((sum, box) => {
    const parts = on.map((each) => {
      const width =
        Math.min(box.x + box.width, each.x + each.width) -
        Math.max(box.x, each.x);
      const height =
        Math.min(box.y + box.height, each.y + each.height) -
        Math.max(box.y, each.y);
      return width > 0 && height > 0 ? width * height : 0;
    });
    return sum + Math.max(0, ...parts);
  }, 0);
  return all ? over / all : 0;
}

/** From here, a stroke's place is what is painted over it already: nothing more is hidden there. */
const ALL_COVERED = 0.9;
/** On a picture's own layer, what covers more than this of a stroke is what shows of its place. */
const MOSTLY = 0.5;

/**
 * Where a stroke that paints and reads `marks` goes: where it is aimed, or
 * right over the topmost retouching layer above that which it is tangled
 * with, and those that follow it. Never so far that it hides something laid
 * on the photo before, a title: as far as it can go without.
 */
export function placeFor(
  photo: PhotoDocument,
  on: RetouchOn,
  marks: Marks,
  seen: Seen,
): Place {
  const base = strokesPlace(photo, on);
  const { steps } = photo;
  for (let i = steps.length - 1; i >= base.index; i--) {
    const step = steps[i];
    if (!isHandStep(step) || !isStepOn(photo, step)) continue;
    const over = marksOf(step, seen.frame);
    if (!over) continue;
    const picture = step.groupId !== base.groupId && pictureUnder(photo, step);
    // On a picture laid there: only where it is what shows of the place.
    const tangled = picture
      ? coveredBy(marks.painted, over.painted) > MOSTLY
      : anyMeet(marks.painted, over.painted) ||
        (on.on === 'layer'
          ? step.groupId === base.groupId && anyMeet(marks.reads, over.painted)
          : anyMeet(marks.reads, over.painted) ||
            !!over.always ||
            anyMeet(over.reads, marks.painted));
    if (!tangled) continue;
    const { groupId } = step;
    // What is on its own layer with it is what it is painted on.
    const own = layerStart(photo, step);
    if (
      coveredBy(marks.painted, over.painted) >= ALL_COVERED ||
      laidOver(photo, [base.index, i], marks.painted, seen).every(
        (at) => at === own,
      )
    ) {
      return {
        index: overRetouched(photo, i + 1, groupId),
        ...(groupId ? { groupId } : {}),
      };
    }
  }
  const { start: _, ...place } = base;
  return place;
}

/** Why nothing can be put on a layer. */
export function placeHeld(
  photo: PhotoDocument,
  { groupId }: Place,
): 'locked' | undefined {
  const own = groupId && ownStepOf(photo, groupId);
  return own && isHeld(photo, own, 'content') ? 'locked' : undefined;
}

/** What a stroke needs of a layer to be put on it, not over it: made the same way, and shown as it is. */
export type Going = {
  kind: HandKind;
  /** The values it has to have, as the step's layer says them. */
  same: Record<string, unknown>;
};

/** The layer right under a place, when strokes made so may go on it. */
export function goesOn(
  photo: PhotoDocument,
  { index, groupId }: Place,
  going: Going,
): Step | null {
  const step = photo.steps[index - 1];
  return step && step.groupId === groupId && takesMore(photo, step, going)
    ? step
    : null;
}

/** Whether a layer is one strokes made so may be added to. */
export function takesMore(
  photo: PhotoDocument,
  step: Step,
  { kind, same }: Going,
): boolean {
  if (step.toolId !== `layer:${kind}`) return false;
  if (!isStepOn(photo, step) || isHeld(photo, step, 'content')) {
    return false;
  }
  // Laid before its layer moved its picture, it is of places on that one.
  if (!!step.onShown !== laidOnShown(photo, step.groupId)) return false;
  const props = stepLayers(step)?.[0]?.props;
  return (
    !!props &&
    props.opacity === 100 &&
    props.blend === 'source-over' &&
    Object.entries(same).every(([key, value]) => sameData(props[key], value))
  );
}
