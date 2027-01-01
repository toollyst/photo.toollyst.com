import {
  type Area,
  type FormValues,
  PATTERN_FILL_KEYS,
  type Stroke,
  sameData,
} from '@photo/engine';
import { maskValues } from '../area/area';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { outerMove } from '../layers/board-move';
import { addLayer } from '../layers/layers';
import { isStepLocked, isStepOn, selectedThing, zoneSpans } from '../read';

/*
 * Photoshop's Pattern Stamp: a pattern painted where a brush goes. Here it
 * is a layer all over the picture filled with the pattern, showing only
 * where it is painted: strokes apart meet in one pattern, and which pattern,
 * its color and its size are the layer's to change after.
 */

const SHAPE_TOOL = 'layer:shape';

/** The pattern painted: a shape's fill values (`fillPattern`, `fillPatternArt`, `fill`, `fillPatternSize` …). */
export type PaintedPattern = FormValues;

export type PatternStrokes = {
  pattern: PaintedPattern;
  strokes: readonly Stroke[];
  /** What is selected: the strokes are kept inside. */
  within?: Area | null;
  /** Where a repeat begins (0–1): the strokes' own, on a layer of their own; the picture's corner when left out. */
  origin?: { x: number; y: number } | null;
};

const KEYS = ['fill', ...PATTERN_FILL_KEYS];

/** Of a fill's values, the pattern alone. */
const patternOf = (values: FormValues): FormValues =>
  Object.fromEntries(
    KEYS.flatMap((key) => (key in values ? [[key, values[key]]] : [])),
  );

const MASKS = ['mask', 'maskStrokes', 'maskSelection'] as const;

/** The mask that shows what strokes paint, inside what was selected. */
function paintedMask(
  strokes: readonly Stroke[],
  within: Area | null,
): FormValues {
  if (!within) {
    return maskValues({
      kind: 'brush',
      strokes: [...strokes],
      // Its edge is the strokes' own.
      feather: 0,
      invert: false,
    });
  }
  return maskValues({
    kind: 'area',
    area: {
      parts: [
        { op: 'add', shape: { kind: 'paint', strokes: [...strokes] } },
        { op: 'intersect', shape: { kind: 'area', area: within } },
      ],
      feather: 0,
      invert: false,
    },
  });
}

/** The strokes a layer's pattern shows through, and what they are kept inside of; null when it isn't one painted here. */
export function patternStrokes({
  toolId,
  values,
}: Pick<Step, 'toolId' | 'values'>): {
  strokes: Stroke[];
  within: Area | null;
} | null {
  if (toolId !== SHAPE_TOOL || values.fillStyle !== 'pattern') return null;
  if (values.maskInvert || values.maskOff) return null;
  if (values.mask === 'brush') {
    return { strokes: values.maskStrokes as Stroke[], within: null };
  }
  if (values.mask !== 'area') return null;
  const { parts } = values.maskSelection as Area;
  const [painted, kept, ...more] = parts;
  return !more.length &&
    painted?.shape.kind === 'paint' &&
    kept?.op === 'intersect' &&
    kept.shape.kind === 'area'
    ? { strokes: painted.shape.strokes, within: kept.shape.area }
    : null;
}

/** The painted pattern more strokes go on with: the layer selected, or the one on top. */
export function patternPainted(photo: PhotoDocument): Step | null {
  const [, end] = zoneSpans(photo).layer;
  const free = (step: Step | null | undefined) =>
    step &&
    patternStrokes(step) &&
    // Moved as a picture, a place on it is another of the photo's.
    !outerMove(photo, step.groupId) &&
    isStepOn(photo, step) &&
    !isStepLocked(photo, step)
      ? step
      : null;
  return free(selectedThing(photo)) ?? free(photo.steps[end - 1]);
}

/** The pattern a painted layer has, for the brush to go on with. */
export const patternOn = (step: Step): PaintedPattern => patternOf(step.values);

/** The layer `painted` goes on with: one of the very same pattern, from the same place and in the same selection; null when it is a new one. */
function goesOn(
  photo: PhotoDocument,
  { pattern, within = null, origin }: PatternStrokes,
): Step | null {
  const step = patternPainted(photo);
  const before = step && patternStrokes(step);
  if (!step || !before || origin) return null;
  const { x, y } = step.values.placement as { x: number; y: number };
  const wanted = patternOf(pattern);
  return x === 0 &&
    y === 0 &&
    sameData(before.within, within) &&
    Object.entries(wanted).every(([key, value]) =>
      sameData(step.values[key], value),
    )
    ? step
    : null;
}

/**
 * Strokes that paint a pattern: more of the layer that has it, else on a
 * new one on top. Strokes that erase take back what was painted on the one
 * there is, whatever its pattern. One undo; the result is the layer's id.
 */
export function paintPattern(
  photo: PhotoDocument,
  painted: PatternStrokes,
  others: string[],
): Edit<string> | null {
  const { pattern, strokes, within = null, origin } = painted;
  if (!strokes.length) return null;
  const takes = strokes.every(({ erase }) => erase);
  const layer = takes ? patternPainted(photo) : goesOn(photo, painted);
  if (layer) {
    const before = patternStrokes(layer);
    if (!before) return null;
    const values: FormValues = { ...layer.values };
    for (const key of MASKS) delete values[key];
    Object.assign(
      values,
      paintedMask([...before.strokes, ...strokes], before.within),
    );
    return {
      label: takes ? 'Erase pattern' : 'Paint pattern',
      steps: photo.steps.map((step) =>
        step.id === layer.id ? { ...step, values } : step,
      ),
      selection: photo.selection,
      result: layer.id,
    };
  }
  // Nothing painted yet to take back.
  if (takes) return null;
  const { x, y } = origin ?? { x: 0, y: 0 };
  const added = addLayer(
    { ...photo, selection: { kind: 'output' } },
    {
      toolId: SHAPE_TOOL,
      values: {
        shape: 'rect',
        // From where a repeat begins, before the picture, to past its end.
        placement: { x, y, width: 1 - x, height: 1 - y, rotation: 0 },
        fillStyle: 'pattern',
        ...patternOf(pattern),
        strokeWidth: 0,
        ...paintedMask(strokes, within),
      },
      name: 'Painted pattern',
    },
    others,
  );
  return added && { ...added, label: 'Paint pattern' };
}
