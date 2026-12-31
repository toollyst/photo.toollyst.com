import {
  type Area,
  type AreaPart,
  type AreaShape,
  areaLayerIds,
  type FormValues,
  getLayerSpec,
  givenValue,
  layerKindOf,
  layerSchema,
  normalizeArea,
  type Stroke,
} from '@photo/engine';
import { askedShape } from '../area/found-shape';
import type { PhotoDocument, Step } from '../document';
import { fromBelow } from '../jobs';
import { isDepthBlur, isUnfocused, withFocusOf } from '../photo/depth-focus';
import { maskOf } from '../photo/own-steps';
import { BOARD_TOOL, groupChain } from '../read';
import { CUTOUT_TOOL, maskNow, maskRows } from './mask-parts';

/*
 * What of a photo's masks goes to another photo with its settings: copied to
 * all, synced, kept in a preset, recorded in an action. What was found in the
 * photo under a layer (its sky, its subject) goes as what was looked for, so
 * it is found again there, never as the first photo's outline; what was drawn
 * goes as it is. Which place looks at the photo is told as the engine draws
 * it: a mask on no layer, or only on layers that start as what is under them.
 * On any other it is of what is laid there, and goes with that, pixel for
 * pixel. What a cutout keeps is each photo's own.
 */

type Layers = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Whether what a step's mask is on is the photo itself, as it shows under it. */
export function seesPhoto(photo: Layers, step: Step): boolean {
  const chain = groupChain(photo.groups, step.groupId);
  // A layer's own mask is on what is under the layer.
  const on = step.toolId === BOARD_TOOL ? chain.slice(1) : chain;
  return on.every(
    (id) => !photo.groups[id]?.board || fromBelow(photo.groups[id]),
  );
}

/** What pixels of a mask are asked for by on another photo; null where they weren't found in what is under the layer: what it draws goes along, and they are of that. */
const askedOf = ({ found }: Extract<AreaShape, { kind: 'pixels' }>) =>
  found && !areaLayerIds({ ...ALONE, parts: [{ op: 'add', shape: found }] })[0]
    ? askedShape(found)
    : null;

const ALONE = { feather: 0, invert: false };

/** A shape as it is asked of another photo: itself where nothing of it was found in this one. */
function sentShape(shape: AreaShape): AreaShape {
  switch (shape.kind) {
    case 'pixels':
      return askedOf(shape) ?? shape;
    case 'moved': {
      const [part, ...more] = shape.area.parts;
      // Moved with the photo since, what was looked for was too.
      if (!more.length && part?.shape.kind === 'pixels') {
        return askedOf(part.shape) ?? shape;
      }
      const area = sentArea(shape.area);
      return area === shape.area ? shape : { ...shape, area };
    }
    case 'area': {
      const { drawn, ...rest } = shape;
      const area = sentArea(shape.area);
      return area === shape.area && !drawn ? shape : { ...rest, area };
    }
    case 'calc': {
      const [source, onto] = [sentArea(shape.source), sentArea(shape.onto)];
      return source === shape.source && onto === shape.onto
        ? shape
        : { ...shape, source, onto };
    }
    default:
      return shape;
  }
}

/** An area as it is asked of another photo: what was found in this one is looked for again there. */
export function sentArea(area: Area): Area {
  let same = true;
  const parts = area.parts.map((part): AreaPart => {
    const shape = sentShape(part.shape);
    if (shape === part.shape) return part;
    same = false;
    return { ...part, shape };
  });
  return same ? area : { ...area, parts };
}

/** The values a cutout has of its photo alone (its spec's `own`). */
export const ownKeys = (step: Pick<Step, 'toolId'>): string[] => {
  const spec = getLayerSpec(layerKindOf(step.toolId) ?? '');
  return spec
    ? Object.entries(spec.props)
        .filter(([, prop]) => prop.own || prop.type === 'lens')
        .map(([key]) => key)
    : [];
};

/** Whether a cutout keeps what a hand or a selection says, not what a model finds. */
export const keepsSelected = ({
  toolId,
  values,
}: Pick<Step, 'toolId' | 'values'>): boolean =>
  toolId === CUTOUT_TOOL && !!values.keep;

/** Whether what a cutout keeps is the subject, gone over by hand: its first part that is on adds one, whatever was done to it since. */
function isOfSubject(photo: Layers, step: Step): boolean {
  const mask = maskNow(photo, step.id);
  if (!mask || mask === 'brightness' || mask.place !== 'keep') return false;
  const first = maskRows(mask).find(({ role, off }) => role !== 'edge' && !off);
  if (first?.op !== 'add' || first.outside || first.role !== 'part') {
    return false;
  }
  const { shape } = first;
  const kept = shape.kind === 'moved' ? shape.area.parts[0]?.shape : shape;
  const asked = kept?.kind === 'pixels' ? kept.found : kept;
  return asked?.kind === 'subject';
}

/**
 * A cutout as it goes to another photo: as the model's, without what is of
 * this photo. Null for one that doesn't: it keeps something else (a thing
 * selected), whose outline is this photo's.
 */
function sentCutout(photo: Layers, step: Step): Step | null {
  if (keepsSelected(step) && (maskOf(step) || !isOfSubject(photo, step))) {
    return null;
  }
  const own = ownKeys(step);
  if (!own.some((key) => step.values[key])) return step;
  return {
    ...step,
    values: Object.fromEntries(
      Object.entries(step.values).filter(([key]) => !own.includes(key)),
    ),
  };
}

/**
 * Strokes that healed from places found on this photo, as they go to
 * another: each finds its own there. A place put there by hand goes with it.
 */
function sentStrokes(step: Step): Step {
  const strokes = step.values.strokes as Stroke[] | undefined;
  if (step.toolId !== 'layer:heal' || !strokes?.some(({ found }) => found)) {
    return step;
  }
  return {
    ...step,
    values: {
      ...step.values,
      strokes: strokes.map((stroke) => {
        if (!stroke.found) return stroke;
        const { found: _found, from: _from, ...rest } = stroke;
        return rest;
      }),
    },
  };
}

/** What a crop of this photo cut off what a step moves is kept for this photo. */
function withoutWhole(step: Step): Step {
  if (!step.values.wholeOf) return step;
  const { whole: _whole, wholeOf: _of, ...values } = step.values;
  return { ...step, values };
}

/** The same step with each length no more than it may be given: on a photo cropped small it is a larger share than any, and the other is given it. */
function withinGiven(step: Step): Step {
  const spec = getLayerSpec(layerKindOf(step.toolId) ?? '');
  if (!spec) return step;
  const schema = layerSchema(spec);
  const past = Object.entries(step.values).flatMap(([key, value]) => {
    const prop = schema[key];
    if (prop?.type !== 'number' || !prop.of) return [];
    const given = givenValue(prop, value) as FormValues[string];
    return given === value ? [] : [[key, given] as const];
  });
  return past.length
    ? { ...step, values: { ...step.values, ...Object.fromEntries(past) } }
    : step;
}

/** A step as it goes to another photo; null for one that doesn't go. The very step when nothing of it is this photo's. */
export function sentStep(photo: Layers, step: Step): Step | null {
  const own = withinGiven(withoutWhole(step));
  // How far things are is each photo's own: what is in focus is found there.
  const sent = isDepthBlur(step)
    ? isUnfocused(step)
      ? own
      : withFocusOf(own, null)
    : step.toolId === CUTOUT_TOOL
      ? sentCutout(photo, own)
      : sentStrokes(own);
  if (sent?.values.mask !== 'area' || !seesPhoto(photo, step)) return sent;
  const area = normalizeArea(sent.values.maskSelection);
  const as = area && sentArea(area);
  return as && as !== area
    ? { ...sent, values: { ...sent.values, maskSelection: as } }
    : sent;
}

/** Whether a photo has a cutout that doesn't go to another: that one's own is left alone then. */
export const holdsCutout = (photo: Layers): boolean =>
  photo.steps.some(
    (step) =>
      step.toolId === CUTOUT_TOOL &&
      !step.groupId &&
      sentCutout(photo, step) === null,
  );

/** A photo as its settings go to another, those that don't left out; the very one when all go as they are. */
export function sentPhoto<Photo extends Layers>(photo: Photo): Photo {
  let same = true;
  const steps = photo.steps.flatMap((step) => {
    const sent = sentStep(photo, step);
    if (sent !== step) same = false;
    return sent ? [sent] : [];
  });
  return same ? photo : { ...photo, steps };
}
