import {
  type Brush,
  defaultsOf,
  getLayerSpec,
  layerKindOf,
  layerSchema,
  type Size,
  STROKE_SIZE,
  type Stroke,
  sameData,
} from '@photo/engine';
import type { PhotoDocument, Step } from '../document';
import { chained, type Edit } from '../edit';
import { editStepProp } from '../edits';
import { addLayer } from '../layers/layers';
import { isHeld } from '../layers/locks';
import { clipTo } from '../mask/clip';
import {
  BOARD_TOOL,
  groupChain,
  groupSpan,
  isStepOn,
  onlyThingOn,
  selectedThing,
  zoneSpans,
} from '../read';
import { stepLayers } from '../step-layers';

/*
 * Painting with the Brush: where a stroke goes, and what the photo would be
 * were its layer painted all over like it. How much a brush covers of a
 * place takes the photo from what it is there to that, in a straight line,
 * whatever the layer's opacity, blend mode, masks and what lies over it: so
 * the stage shows a stroke while it is drawn as the photo will have it.
 */

/** The layer a brush paints on. */
export const PAINT_TOOL = 'layer:paint';

/** The paint a stroke goes on now: what is selected, when it is paint. */
export function paintedOn(photo: PhotoDocument): Step | null {
  const step = selectedThing(photo);
  return step?.toolId === PAINT_TOOL ? step : null;
}

export const strokesOn = (step: Step | null): readonly Stroke[] =>
  (step?.values.strokes as Stroke[] | undefined) ?? [];

/**
 * A stroke painted on the paint selected, or on a new layer of paint; one
 * undo. Its result is the paint's step. Null where one that takes away has
 * no paint to take it from.
 */
export function paintStroke(
  photo: PhotoDocument,
  stroke: Stroke,
  {
    name,
    others,
    more = [],
  }: {
    name: string;
    others: string[];
    /** Painted with it, after it: the rest of one that goes over an edge. */
    more?: readonly Stroke[];
  },
): Edit<string> | null {
  const step = paintedOn(photo);
  if (!step) {
    if (stroke.erase) return null;
    const paint = {
      toolId: PAINT_TOOL,
      name,
      values: { strokes: [stroke, ...more] },
    };
    const on = selectedThing(photo);
    if (!on || !isHeld(photo, on, 'clear')) {
      return addLayer(photo, paint, others);
    }
    // What is clear on it is locked: the paint shows only where it draws.
    let made: string | null = null;
    const edit = chained(photo, [
      (now) => {
        const added = addLayer(now, paint, others);
        made = added?.result ?? null;
        return added;
      },
      (now) =>
        made
          ? clipTo(now, {
              ids: [made],
              by:
                on.groupId && onlyThingOn(now, on.groupId)?.id === on.id
                  ? on.groupId
                  : on.id,
            })
          : null,
    ]);
    return edit && made ? { ...edit, result: made } : null;
  }
  const clear = isHeld(photo, step, 'clear');
  // Nothing is taken off where only what is painted already may be painted on.
  if (clear && stroke.erase) return null;
  const edit = editStepProp(
    photo,
    step.id,
    'layer.strokes',
    [
      ...strokesOn(step),
      ...[stroke, ...more].map((each) =>
        clear ? { ...each, onPaint: true } : each,
      ),
    ],
    { separate: true },
  );
  return edit && { ...edit, result: step.id };
}

/** Whether a step's layers are as they are when nothing is set of them, but for `but`. */
function isBare(step: Step, but: readonly string[] = []): boolean {
  const spec = getLayerSpec(layerKindOf(step.toolId) ?? '');
  const [layer] = stepLayers(step) ?? [];
  if (!spec || !layer) return false;
  const bare: Record<string, unknown> = defaultsOf(layerSchema(spec));
  return Object.entries(bare).every(
    ([key, value]) =>
      but.includes(key) || sameData(value, layer.props[key] ?? value),
  );
}

/** What of paint is its own, and nothing of how it lies on the photo. */
const OWN = [
  'strokes',
  'symmetry',
  'symmetryX',
  'symmetryY',
  'symmetryAngle',
  'segments',
  'symmetrySize',
];

/** The photo with one stroke more, as the next would be put on it, and the step it is on. */
function withStroke(photo: PhotoDocument, stroke: Stroke) {
  const edit = paintStroke(photo, stroke, { name: '', others: [] });
  if (!edit) return null;
  const { steps, groups = photo.groups, selection, result } = edit;
  return { photo: { ...photo, steps, groups, selection }, stepId: result };
}

/**
 * Whether the paint of a stroke shows as it is: nothing lies over it, and
 * its layer (and those that is on) lets nothing through and changes
 * nothing.
 */
export function paintShowsPlain(photo: PhotoDocument, stroke: Stroke): boolean {
  if (stroke.erase || (stroke.brush?.blend ?? 'normal') !== 'normal') {
    return false;
  }
  const next = withStroke(photo, stroke);
  if (!next) return false;
  const { steps, groups } = next.photo;
  const index = steps.findIndex((each) => each.id === next.stepId);
  const step = steps[index];
  const over = steps.slice(index + 1, zoneSpans(next.photo).layer[1]);
  if (
    !isBare(step, OWN) ||
    over.some(
      (each) => each.toolId !== BOARD_TOOL && isStepOn(next.photo, each),
    )
  ) {
    return false;
  }
  return groupChain(groups, step.groupId).every((id) => {
    const span = groupSpan(next.photo, id);
    const board = span && steps[span.start];
    return board?.toolId === BOARD_TOOL && isBare(board);
  });
}

/**
 * The photo were its layer painted all over as a stroke paints (its color
 * or its pattern, by its blend; taken away, by one that erases): as much of
 * this shows, in place of the photo, as the brush covers. Null where the
 * stroke paints nothing.
 */
export function paintedAllOver(
  photo: PhotoDocument,
  { erase, color, brush = {}, points }: Stroke,
  frame: Size,
): Pick<PhotoDocument, 'steps' | 'groups'> | null {
  const {
    blend,
    purity,
    pattern,
    patternColor,
    patternBackground,
    patternSize,
    patternAngle,
  } = brush;
  const [short, long] = [
    Math.min(frame.width, frame.height),
    Math.max(frame.width, frame.height),
  ];
  const next = withStroke(photo, {
    erase,
    color,
    points: points.slice(0, 2),
    // From anywhere on it, past every corner.
    size: Math.min(STROKE_SIZE.max, (400 * long) / short),
    brush: {
      hardness: 100,
      blend,
      purity,
      pattern,
      patternColor,
      patternBackground,
      patternSize,
      patternAngle,
    },
  });
  return next && { steps: next.photo.steps, groups: next.photo.groups };
}

/**
 * What is under the paint a stroke goes on, by itself: what one that
 * reaches only like colors looks at (`Stroke.autoMask`). Null where the
 * stroke paints nothing.
 */
export function underPaint(
  photo: PhotoDocument,
  stroke: Stroke,
): Pick<PhotoDocument, 'steps' | 'groups'> | null {
  const next = withStroke(photo, stroke);
  if (!next) return null;
  const { steps, groups } = next.photo;
  let at = steps.findIndex((each) => each.id === next.stepId);
  // Nor the layers it is the first on: they have nothing yet.
  while (steps[at - 1]?.toolId === BOARD_TOOL) at--;
  return { steps: steps.slice(0, at), groups };
}

/** A brush as a stroke on a photo so many pixels on its shorter side has it: nothing of what it was made for. */
export function brushOnPhoto(
  { madeSize: _size, grainWide, ...brush }: Brush,
  short: number,
): Brush {
  return grainWide
    ? { ...brush, textureScale: Math.round((1e6 * grainWide) / short) / 1e4 }
    : brush;
}
