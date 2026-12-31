import type { Rect, Size } from '@photo/engine';
import { type PictureAspect, showsThrough } from '../canvas/layout';
import type { PhotoDocument, Step } from '../document';
import { isPicture, isThing } from '../layers/draws';
import { layerName } from '../layers/layer-name';
import { turnedBounds } from '../layers/transform';
import { maskStepOf } from '../mask/clip';
import { ownIndex } from '../photo/own';
import { ownEnd } from '../photo/own-steps';
import {
  BOARD_TOOL,
  groupChain,
  groupSpan,
  groupSteps,
  isStepLocked,
  isStepOn,
  onlyThingOn,
  ownStepOf,
  RAW_TOOL,
  selectedThing,
  stepIndex,
  stepZone,
  zoneSpans,
} from '../read';
import { isHandStep } from '../retouch/retouch';
import { stepLayers } from '../step-layers';
import { meetOf, shownBox } from './area-box';

/*
 * What is done with a selection, and on what: the one place where it is
 * worked out, for the line that says so before anything is pressed, the
 * buttons, the Delete key, the Add sheet and the agent alike. Told from the
 * document and the box round the selection, which are there at once.
 *
 * Erasing works on the layer selected where the selection is on it, else on
 * the photo. An adjustment of the selected part lies over things, so it
 * changes all that is under it there: over a picture or a fill, or else
 * under all that is laid on the photo, so a title over the sky keeps its
 * color. What was filled over a picture is gone on from over it.
 */

/** What the uses are aimed at: told by these rules, or as the person chose. */
export type AreaAim = 'auto' | 'photo' | 'layer';

/** What can be done with a selection that is on something: the others go on top. */
export type AreaUse = 'erase' | 'fill' | 'adjust' | 'background';

/** What one use is on, and where what it makes goes. */
export type UseOn = {
  /**
   * `photo`: the photo under all that is laid on it. `layer`: the layer
   * selected. `shown`: what shows over a layer, up to a fill made there.
   */
  on: 'photo' | 'layer' | 'shown';
  /**
   * The layer that is (or is right under where it goes), as the layers'
   * list calls it; null for the photo.
   */
  name: string | null;
  /** Where a new step goes. */
  index: number;
  /** `layer`: whose mask hides what is erased of it (a step's or a group's id); null when it can hold none. */
  maskId?: string | null;
  /** Why it can't be done. */
  held?: 'locked' | 'hidden' | 'blank' | 'unmaskable';
};

export type AreaUses = Record<AreaUse, UseOn> & {
  /** The layer the uses can be aimed at: the thing selected; null when none is. */
  layer: { stepId: string; name: string } | null;
};

/** What the uses are worked out with. */
export type UsesOn = {
  /** The box round the selection (`areaBox`, or as its drawing told); null for none. */
  box: Rect | null;
  /** The picture the layers draw on, in pixels. */
  frame: Size;
  aim?: AreaAim;
  /** Whether there is no photo under the layers (`hasBlankBottom`). */
  blank?: boolean;
  pictureAspect?: PictureAspect;
};

/** The index right over the outermost layer a step is in, or over the step. */
function overOutermost(photo: PhotoDocument, step: Step): number {
  const outermost = groupChain(photo.groups, step.groupId).at(-1);
  const span = outermost ? groupSpan(photo, outermost) : null;
  return (span ? span.end : stepIndex(photo, step.id)) + 1;
}

/**
 * The index over the retouching steps that follow one another from `index`
 * on, in no layer: a fill made since is under what comes next, so what is
 * erased again there shows.
 */
export function overRetouched(
  { steps }: Pick<PhotoDocument, 'steps'>,
  index: number,
  /** The layer they are on; none when left out. */
  groupId?: string,
): number {
  let at = index;
  while (steps[at] && steps[at].groupId === groupId && isHandStep(steps[at])) {
    at++;
  }
  return at;
}

/** Where erasing from the photo itself goes: over what was retouched of it before, under every adjustment. */
export function photoIndex(photo: PhotoDocument): number {
  const first = photo.steps.findIndex(
    (step) => stepZone(step) !== 'canvas' && step.toolId !== RAW_TOOL,
  );
  return overRetouched(photo, first < 0 ? photo.steps.length : first);
}

/** What lies right under `index` over the photo, by the outermost layer it is on; null when nothing is laid there. */
function underName(photo: PhotoDocument, index: number): string | null {
  if (index <= ownEnd(photo)) return null;
  const step = photo.steps[index - 1];
  const outermost = groupChain(photo.groups, step.groupId).at(-1);
  const own = outermost && ownStepOf(photo, outermost);
  return layerName(photo, own || step);
}

const FILLS: ReadonlySet<string> = new Set([
  'layer:fill',
  'layer:gradient',
  'layer:pattern',
]);

/** Colors that are clear all over. */
const isClear = (color: unknown) =>
  typeof color === 'string' && /^#[0-9a-f]{6}00$/i.test(color);

/**
 * Whether a step is a fill of what is selected, hiding all that is under it
 * there: a fill layer, or a shape or path filled whose box covers the
 * selection's (a hard-edged selection filled is a path), give or take a pixel.
 */
function covers(photo: PhotoDocument, step: Step, on: UsesOn): boolean {
  if (FILLS.has(step.toolId)) return true;
  if (step.toolId !== 'layer:shape' && step.toolId !== 'layer:path') {
    return false;
  }
  const props = stepLayers(step)?.[0]?.props ?? {};
  const { box, frame } = on;
  if (!box || props.shape === 'line' || isClear(props.fill)) return false;
  const of = turnedBounds(
    props.placement as Parameters<typeof turnedBounds>[0],
    frame,
  );
  const [x, y] = [1 / frame.width, 1 / frame.height];
  return (
    !showsThrough(photo, step) &&
    of.x <= box.x + x &&
    of.y <= box.y + y &&
    of.x + of.width >= box.x + box.width - x &&
    of.y + of.height >= box.y + box.height - y
  );
}

/** The step, and what is on it when it is a layer's own. */
const thingsOf = (photo: PhotoDocument, step: Step): Step[] =>
  step.toolId === BOARD_TOOL && step.groupId
    ? groupSteps(photo, step.groupId)
    : [step];

/** Whose mask hides what is erased of a thing (a step's or a layer's id): its own, or that of the smart object it is on, which moves what is on it. */
export function maskOnOf(photo: PhotoDocument, step: Step): string | null {
  if (showsThrough(photo, step)) {
    const moving = groupChain(photo.groups, step.groupId).filter((id) => {
      const own = ownStepOf(photo, id);
      return (
        own !== step && !!own && showsThrough(photo, { ...step, groupId: id })
      );
    });
    return moving.at(-1) ?? null;
  }
  const { groupId } = step;
  if (step.toolId === BOARD_TOOL) return groupId ?? null;
  // Its own though its layer has one, so what is erased goes with it.
  if (maskStepOf(photo, step.id)) return step.id;
  return groupId && onlyThingOn(photo, groupId)?.id === step.id
    ? groupId
    : null;
}

/** What the layer selected is to the uses, where the selection is on it. */
function layerUse(photo: PhotoDocument, step: Step): UseOn {
  const maskId = maskOnOf(photo, step);
  const moved = maskId && photo.groups[maskId] && ownStepOf(photo, maskId);
  const named = moved && showsThrough(photo, step) ? moved : step;
  const held = isStepLocked(photo, step)
    ? 'locked'
    : isStepOn(photo, step)
      ? undefined
      : 'hidden';
  return {
    on: 'layer',
    name: layerName(photo, named),
    index: overRetouched(photo, overOutermost(photo, step)),
    maskId,
    ...(held ? { held } : {}),
  };
}

/** Over the topmost picture the selection is on, on a canvas with no photo under it; its top without one. */
function overPictures(photo: PhotoDocument, on: UsesOn): number {
  const { box, frame, pictureAspect } = on;
  const [start, end] = zoneSpans(photo).layer;
  for (let i = end - 1; box && i >= start; i--) {
    const step = photo.steps[i];
    if (step.toolId === BOARD_TOOL || !isPicture(photo, step)) continue;
    if (!isStepOn(photo, step)) continue;
    const shown = shownBox(photo, step, frame, pictureAspect);
    if (shown && meetOf(shown, box)) {
      return overRetouched(photo, overOutermost(photo, step));
    }
  }
  return end;
}

/** What each use of the selection is on, and where what it makes goes. */
export function areaUses(photo: PhotoDocument, on: UsesOn): AreaUses {
  const { box, frame, aim = 'auto', blank = false, pictureAspect } = on;
  const step = selectedThing(photo) ?? null;
  const thing = step && isThing(photo, step) ? step : null;
  const layer = thing && { stepId: thing.id, name: layerName(photo, thing) };
  const chosen = aim === 'layer' && !!thing;

  const whole: UseOn = {
    on: 'photo',
    name: null,
    index: photoIndex(photo),
    ...(blank ? { held: 'blank' as const } : {}),
  };
  const background: UseOn = {
    ...whole,
    index: ownIndex(photo, 'layer:cutout'),
  };
  /** Laid at `index`, it changes all that is under it. */
  const laid = (index: number): UseOn => {
    const name = underName(photo, index);
    return { on: name === null ? 'photo' : 'shown', name, index };
  };

  // The layer selected, where the selection is on it.
  const shown =
    thing && box ? shownBox(photo, thing, frame, pictureAspect) : null;
  if (
    thing &&
    (chosen || (aim === 'auto' && shown && box && meetOf(shown, box)))
  ) {
    const use = layerUse(photo, thing);
    const picture = isPicture(photo, thing);
    const under = underName(photo, use.index);
    const over: UseOn = { ...use, name: under };
    const cover = thingsOf(photo, thing).some((each) =>
      covers(photo, each, on),
    );
    const adjust = blank ? laid(overPictures(photo, on)) : laid(ownEnd(photo));
    return {
      layer,
      erase: use.maskId ? use : { ...use, held: use.held ?? 'unmaskable' },
      fill: over,
      adjust: chosen || picture || cover ? over : adjust,
      background: chosen || picture ? use : background,
    };
  }

  // A fill made over what is laid: gone on from over it.
  if (aim !== 'photo' && step && isHandStep(step)) {
    const at = overOutermost(photo, step);
    if (at > ownEnd(photo)) {
      const over = laid(overRetouched(photo, at));
      return { layer, erase: over, fill: over, adjust: over, background };
    }
  }

  // Right over the adjustment selected; one laid over things only when the
  // photo wasn't asked for.
  const beside =
    step && !thing && !isHandStep(step) && stepZone(step) === 'layer'
      ? overOutermost(photo, step)
      : null;
  const own = ownEnd(photo);
  const adjust =
    beside !== null && (aim !== 'photo' || beside <= own)
      ? beside
      : blank
        ? overPictures(photo, on)
        : own;
  return {
    layer,
    erase: whole,
    fill: whole,
    adjust: laid(adjust),
    background,
  };
}
