import {
  type Area,
  type AreaPart,
  type AreaShape,
  areaName,
  getLayerSpec,
  type LayerData,
  layerSchema,
  normalizeArea,
} from '@photo/engine';

import type { Step } from './document';
import { WHOLE } from './mask-pixels';
import { stepLayers } from './step-layers';

/*
 * A mask as it is drawn. A document says more of one than that: parts that
 * are switched off, what was looked for where pixels are, an edge's values
 * beside the pixels they came to, a mask switched off as a whole. All of it
 * is worked out here, once, so whatever draws a layer (the render worker's
 * jobs, a clip, a vector file) knows none of it: it is given shapes as they
 * always were. What says nothing of this is given as it is.
 */

/** All of the picture, as a shape. */
const ALL: AreaPart = { op: 'add', shape: { kind: 'rect', rect: WHOLE } };

/** An area with every part of it in: all of the picture. */
export const WHOLE_AREA: Area = { parts: [ALL], feather: 0, invert: false };

/** A shape as it is drawn: itself where nothing of it is said otherwise, null when nothing of it is on. */
function drawnShape(shape: AreaShape): AreaShape | null {
  switch (shape.kind) {
    case 'pixels': {
      if (!shape.found && !shape.stays) return shape;
      const { found: _, stays: __, ...pixels } = shape;
      return pixels;
    }
    case 'area': {
      const { drawn, bare } = shape;
      if (bare) {
        const { feather: _, modify: __, ...parts } = shape.area;
        const area = drawnArea({ ...parts, feather: 0 });
        return area && { kind: 'area', area };
      }
      if (drawn && isDrawn(shape)) return drawnShape(drawn.shape);
      const area = drawnArea(shape.area);
      if (!area) return null;
      return area === shape.area && !drawn ? shape : { kind: 'area', area };
    }
    case 'moved': {
      const area = drawnArea(shape.area);
      return area && (area === shape.area ? shape : { ...shape, area });
    }
    case 'calc': {
      const [source, onto] = [drawnArea(shape.source), drawnArea(shape.onto)];
      if (!source || !onto) return null;
      return source === shape.source && onto === shape.onto
        ? shape
        : { ...shape, source, onto };
    }
    default:
      return shape;
  }
}

type Whole = Extract<AreaShape, { kind: 'area' }>;

/** Whether an area kept with pixels of it is what they were drawn of still. */
export const isDrawn = ({ area, drawn }: Whole): boolean =>
  !!drawn && drawn.of === areaName(area);

/**
 * An area kept whole once `area` is what it was moved to: the pixels kept of
 * it moved the same way (`move`) are of that. Those that were of what it was
 * before a change go.
 */
export function drawnAs(
  shape: Whole,
  area: Area,
  move: (drawn: AreaShape) => AreaShape,
): Whole {
  const { drawn, ...rest } = shape;
  const now = normalizeArea(area);
  return drawn && now && isDrawn(shape)
    ? { ...rest, area, drawn: { of: areaName(now), shape: move(drawn.shape) } }
    : { ...rest, area };
}

const drawnAreas = new WeakMap<Area, { area: Area | null }>();

/**
 * An area as it is drawn (see above): the very one when nothing in it is
 * said otherwise. Null when none of its parts is on: as if there were none.
 */
export function drawnArea(area: Area): Area | null {
  const known = drawnAreas.get(area);
  if (known) return known.area;
  let same = !area.shown;
  const parts = area.parts.flatMap((part): AreaPart[] => {
    const shape = part.off ? null : drawnShape(part.shape);
    if (shape === part.shape) return [part];
    same = false;
    return shape ? [{ op: part.op, shape }] : [];
  });
  const { shown, ...rest } = area;
  const made = same
    ? area
    : parts.length
      ? { ...rest, parts: shown ? [ALL, ...parts] : parts }
      : shown && !area.parts.length
        ? { ...rest, parts: [ALL] }
        : null;
  drawnAreas.set(area, { area: made });
  return made;
}

/** A layer's mask props with it switched off. */
const NONE = { mask: 'none', maskSelection: null, maskOff: false };

/** The props of a kind of layer, besides its mask, that are areas (what a cutout keeps). */
const areaProps = new Map<string, readonly string[]>();

function areaPropsOf(kind: string): readonly string[] {
  let keys = areaProps.get(kind);
  if (!keys) {
    const spec = getLayerSpec(kind);
    keys = spec
      ? Object.entries(layerSchema(spec)).flatMap(([key, prop]) =>
          prop.type === 'area' && key !== 'maskSelection' ? [key] : [],
        )
      : [];
    areaProps.set(kind, keys);
  }
  return keys;
}

/** What an area of a step's values is drawn as, by what is stored: its layers are made anew at each value set, the area with them. */
const stored = new WeakMap<object, { area: Area | null }>();

function drawnOf(raw: unknown, area: Area): Area | null {
  if (typeof raw !== 'object' || raw === null) return drawnArea(area);
  const known = stored.get(raw);
  if (known) return known.area;
  const made = drawnArea(area);
  stored.set(raw, { area: made });
  return made;
}

/** A layer's props as it is drawn; null when they are as they are. */
function drawnProps(
  { kind, props }: LayerData,
  values: Step['values'],
): Record<string, unknown> | null {
  let next: Record<string, unknown> | null = null;
  const set = (more: Record<string, unknown>) => {
    next = { ...(next ?? props), ...more };
  };
  if (props.mask !== undefined && props.mask !== 'none') {
    const area = props.maskSelection as Area | null;
    if (props.maskOff) set(NONE);
    else if (props.mask === 'area' && area) {
      const drawn = drawnOf(values.maskSelection, area);
      if (!drawn) set(NONE);
      else if (drawn !== area) set({ maskSelection: drawn });
    }
  }
  for (const key of areaPropsOf(kind)) {
    const area = props[key] as Area | null;
    // None of its parts on: nothing is taken away, not what a model finds.
    const drawn = area && (drawnOf(values[key], area) ?? WHOLE_AREA);
    if (drawn && drawn !== area) set({ [key]: drawn });
  }
  return next;
}

const drawnLayers = new WeakMap<LayerData[], LayerData[]>();

/** A step's layers (`stepLayers`) as they are drawn; null for an unknown tool. */
export function layersDrawn(step: Step): LayerData[] | null {
  const layers = stepLayers(step);
  if (!layers) return null;
  const known = drawnLayers.get(layers);
  if (known) return known;
  let same = true;
  const made = layers.map((layer) => {
    const props = drawnProps(layer, step.values);
    if (!props) return layer;
    same = false;
    return Object.freeze({ ...layer, props: Object.freeze(props) });
  });
  const drawn = same ? layers : (Object.freeze(made) as LayerData[]);
  drawnLayers.set(layers, drawn);
  return drawn;
}
