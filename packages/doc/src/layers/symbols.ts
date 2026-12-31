import {
  FULL_PLACEMENT,
  imageToBox,
  type PathXY,
  type Placement,
  type Size,
  type SymbolInstance,
  type SymbolismTool,
  spraySymbols,
  symbolism,
} from '@photo/engine';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { isStepLocked } from '../read';
import { addLayer } from './layers';

/*
 * Illustrator's symbol sets as edits: the Symbol Sprayer (a stroke lays
 * copies of a symbol, a new set or more in one) and the symbolism tools
 * (a stroke shifts, scrunches, sizes, spins, stains, screens or removes
 * the copies under it). The copies are values on a `symbols` layer, so
 * every one stays editable; one stroke is one undo. Strokes come in 0–1
 * units of the picture, sizes in % of its shorter side, as a brush's.
 */

export const SYMBOLS_TOOL = 'layer:symbols';

/** A brush's stroke over the picture. */
export type SymbolBrush = {
  /** Where it goes, 0–1 of the picture, in the order drawn. */
  points: readonly PathXY[];
  /** Its width, % of the picture's shorter side. */
  size: number;
};

export type SprayInput = SymbolBrush & {
  /** The layer the copies are of (a step or layer id), for a new set. */
  of: string;
  /** Copies per brush width of stroke, 1–10. */
  density?: number;
  /** Their height, % of the picture's shorter side; half the brush when left out. */
  symbolSize?: number;
  sizeVary?: number;
  rotationVary?: number;
  alongStroke?: boolean;
  seed?: number;
};

export type SymbolismInput = SymbolBrush & {
  /** 1–10. */
  intensity?: number;
  reverse?: boolean;
  /** The stainer's color. */
  color?: string;
};

/** A set's box in pixels, and the stroke in its pixels. */
function inBox(placement: Placement, frame: Size, brush: SymbolBrush) {
  const box = {
    width: placement.width * frame.width,
    height: placement.height * frame.height,
  };
  const short = Math.min(frame.width, frame.height);
  const boxShort = Math.min(box.width, box.height) || 1;
  const points = brush.points.map((point) => {
    const at = imageToBox(point, placement, frame);
    return { x: at.x * box.width, y: at.y * box.height };
  });
  return {
    box,
    stroke: { points, radius: ((brush.size / 100) * short) / 2 },
    /** % of the picture's shorter side in % of the box's. */
    toBox: (percent: number) => (percent * short) / boxShort,
  };
}

const setOf = (photo: PhotoDocument, stepId: string) => {
  const step = photo.steps.find((each) => each.id === stepId);
  return step?.toolId === SYMBOLS_TOOL && !isStepLocked(photo, step)
    ? step
    : null;
};

/**
 * The Symbol Sprayer: copies of `of` laid along a stroke, onto the set
 * `stepId`, or a new set on top (the whole picture its box). One undo; the
 * set's step id. Null when there is no such layer or set, or nothing is
 * laid.
 */
export function sprayLayerSymbols(
  photo: PhotoDocument,
  input: SprayInput,
  others: string[],
  frame: Size,
  stepId?: string,
): Edit<string> | null {
  const set = stepId ? setOf(photo, stepId) : null;
  if (stepId && !set) return null;
  const of = set ? String(set.values.brushArt ?? '') : input.of;
  const exists =
    photo.steps.some((step) => step.id === of) || !!photo.groups[of];
  if (!exists || !input.points.length) return null;
  const placement = (set?.values.placement as Placement) ?? FULL_PLACEMENT;
  const { box, stroke, toBox } = inBox(placement, frame, input);
  const before = (set?.values.instances as SymbolInstance[]) ?? [];
  const instances = spraySymbols(before, stroke, box, {
    density: input.density ?? 5,
    size: toBox(input.symbolSize ?? input.size / 2),
    sizeVary: input.sizeVary ?? 0,
    rotationVary: input.rotationVary ?? 0,
    alongStroke: input.alongStroke ?? false,
    seed: input.seed ?? before.length + photo.steps.length + 1,
  });
  if (instances.length === before.length) return null;
  if (!set) {
    return addLayer(
      { ...photo, selection: { kind: 'output' } },
      {
        toolId: SYMBOLS_TOOL,
        values: { brushType: 'scatter', brushArt: of, instances },
        name: 'Sprayed copies',
      },
      others,
    );
  }
  return {
    label: 'Spray symbols',
    steps: photo.steps.map((step) =>
      step.id === set.id
        ? { ...step, values: { ...step.values, instances } }
        : step,
    ),
    selection: photo.selection,
    result: set.id,
  };
}

const TOOL_LABELS: Record<SymbolismTool, string> = {
  shift: 'Shift symbols',
  scrunch: 'Scrunch symbols',
  size: 'Size symbols',
  spin: 'Spin symbols',
  stain: 'Stain symbols',
  screen: 'Screen symbols',
  remove: 'Remove symbols',
};

/**
 * A symbolism tool's stroke over the set `stepId`: the copies under its
 * brush shifted, scrunched, sized, spun, stained, screened or removed. One
 * undo. Null when it is no set or nothing under the brush changes.
 */
export function applySymbolism(
  photo: PhotoDocument,
  stepId: string,
  tool: SymbolismTool,
  input: SymbolismInput,
  frame: Size,
): Edit | null {
  const set = setOf(photo, stepId);
  if (!set) return null;
  const placement = (set.values.placement as Placement) ?? FULL_PLACEMENT;
  const { box, stroke } = inBox(placement, frame, input);
  const before = (set.values.instances as SymbolInstance[]) ?? [];
  const instances = symbolism(before, tool, stroke, box, {
    intensity: input.intensity ?? 5,
    reverse: input.reverse ?? false,
    ...(input.color ? { color: input.color } : {}),
  });
  if (JSON.stringify(instances) === JSON.stringify(before)) return null;
  return {
    label: TOOL_LABELS[tool],
    steps: photo.steps.map((step) =>
      step.id === set.id
        ? { ...step, values: { ...step.values, instances } }
        : step,
    ),
    selection: photo.selection,
    result: undefined,
  };
}
