// Image size (Photoshop's): how large the photo comes out, as one thing a
// person sets and opens again, over the two layers that do it: `upscale`
// (the model, 2× or 4×) and `resize` (the rest, or all of it). They sit at
// the end of the canvas steps, after crops and turns, so what is enlarged
// is what is kept. Pure: the size before them comes from the window
// (`layerFrame` of `withoutSizing`).

import {
  type FormValues,
  layerSize,
  type Size,
  scaleAffine,
  stableStringify,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { insertStep } from '../edits';
import { isStepOn, zoneSpans } from '../read';
import { stepLayers } from '../step-layers';
import { scaledArtboards } from './artboards';
import { setMeasure } from './guides';
import { mapLayout } from './layout-moved';

export const RESIZE_TOOL = 'layer:resize';
export const UPSCALE_TOOL = 'layer:upscale';

/** How the size is said: of the original, one side (the other follows), or both. */
export type SizeSet =
  | { by: 'scale'; scale: number }
  | { by: 'width'; width: number }
  | { by: 'height'; height: number }
  | {
      by: 'free';
      width: number;
      height: number;
      fill: 'stretch' | 'cover' | 'contain';
      /** Behind a picture fitted with padding. */
      background?: string;
    };

/** An image size as it is set. */
export type ImageSizing = {
  size: SizeSet;
  /** Enlarged by the model rather than by the resize alone. */
  ai: boolean;
  /** How the resize alone makes pixels (its `smoothing`, `reduceNoise`). */
  smoothing: string;
  reduceNoise: number;
};

/** What a size comes to on this device, and the steps that make it. */
export type ImageSizePlan = {
  /** The finished picture's size. */
  size: Size;
  /** Why it can't be made: no size, or larger than a canvas here. */
  problem: 'empty' | 'too-large' | null;
  /** Larger than the original: when the model can help. */
  grows: boolean;
  /** What the model makes of it: 2 or 4 times, 0 when it isn't used. */
  factor: 0 | 2 | 4;
  /**
   * What this device keeps the model from: 4× would not fit on the way, so
   * it makes 2× (`two`); 2× would not either (`none`).
   */
  limit: 'two' | 'none' | null;
  /** Larger than the model makes: the resize makes the rest. */
  beyond: boolean;
  /** The steps, by tool with their values. */
  steps: [toolId: string, values: Record<string, unknown>][];
};

const isSizing = (step: Step) =>
  !step.groupId &&
  (step.toolId === RESIZE_TOOL || step.toolId === UPSCALE_TOOL);

/**
 * The index range of the photo's size steps: every upscale and resize next
 * to each other at the end of the canvas steps, hidden ones too.
 */
function sizingSpan(photo: Pick<PhotoDocument, 'steps'>): [number, number] {
  const [, end] = zoneSpans(photo).canvas;
  let start = end;
  while (start > 0 && isSizing(photo.steps[start - 1])) start--;
  return [start, end];
}

/** The photo as it is before its size steps: their original size is its canvas's. */
export function withoutSizing(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
): Pick<PhotoDocument, 'steps' | 'groups'> {
  const [start, end] = sizingSpan(photo);
  return {
    steps: [...photo.steps.slice(0, start), ...photo.steps.slice(end)],
    groups: photo.groups,
  };
}

/** The size `layers` leave, from `size`. */
const sizeAfter = (
  size: Size,
  layers: readonly { kind: string; props: Record<string, unknown> }[],
): Size =>
  layers.reduce<Size>((now, layer) => layerSize(layer, now) ?? now, size);

const layersIn = (photo: Pick<PhotoDocument, 'steps' | 'groups'>) => {
  const [start, end] = sizingSpan(photo);
  return photo.steps
    .slice(start, end)
    .filter((step) => isStepOn(photo, step))
    .flatMap((step) => stepLayers(step) ?? []);
};

/** `set` made `times` larger. */
export function enlarged(set: SizeSet, times: number): SizeSet {
  const px = (n: number) => Math.round(n * times);
  switch (set.by) {
    case 'scale':
      return { by: 'scale', scale: set.scale * times };
    case 'width':
      return { by: 'width', width: px(set.width) };
    case 'height':
      return { by: 'height', height: px(set.height) };
    case 'free':
      return { ...set, width: px(set.width), height: px(set.height) };
  }
}

/** The size as a resize layer set it, on a picture `set` so far. */
function readResize(
  set: SizeSet,
  props: Record<string, unknown>,
  to: Size,
): SizeSet {
  const { mode } = props;
  if (mode === 'exact') {
    const fill = props.fill as 'stretch' | 'cover' | 'contain';
    return {
      by: 'free',
      ...to,
      fill,
      ...(fill === 'contain' ? { background: props.background as string } : {}),
    };
  }
  if (mode === 'scale') {
    const next = enlarged(set, Number(props.scale) / 100);
    // The other sizes round as they are drawn.
    if (next.by === 'width') return { by: 'width', width: to.width };
    if (next.by === 'height') return { by: 'height', height: to.height };
    return next.by === 'free' ? { ...next, ...to } : next;
  }
  // One side, or a box round it: the ratio is as it was.
  if (set.by === 'free') return { ...set, ...to };
  const byHeight =
    mode === 'height' ||
    (mode === 'longest' && to.height > to.width) ||
    (mode === 'fit' && to.width < Number(props.width));
  return byHeight
    ? { by: 'height', height: to.height }
    : { by: 'width', width: to.width };
}

/**
 * The photo's image size as its size steps leave it (those that are on),
 * from `original`, the picture before them; 100% when it has none.
 */
export function imageSizing(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  original: Size,
): ImageSizing {
  const sizing: ImageSizing = {
    size: { by: 'scale', scale: 100 },
    ai: false,
    smoothing: 'automatic',
    reduceNoise: 0,
  };
  let from = original;
  for (const layer of layersIn(photo)) {
    const to = sizeAfter(from, [layer]);
    if (layer.kind === 'upscale') {
      sizing.ai = true;
      sizing.size = enlarged(sizing.size, to.width / from.width);
    } else {
      // A resize that leaves the picture as it is says nothing of its size,
      // unless it asked for that very size.
      const kept =
        to.width === from.width &&
        to.height === from.height &&
        layer.props.enlarge === false;
      if (!kept) sizing.size = readResize(sizing.size, layer.props, to);
      sizing.smoothing = String(layer.props.smoothing);
      sizing.reduceNoise = Number(layer.props.reduceNoise);
    }
    from = to;
  }
  return sizing;
}

/** How many times larger than `original` a size is, by its larger side's. */
function growthOf(set: SizeSet, original: Size): number {
  switch (set.by) {
    case 'scale':
      return set.scale / 100;
    case 'width':
      return set.width / original.width;
    case 'height':
      return set.height / original.height;
    case 'free':
      return Math.max(set.width / original.width, set.height / original.height);
  }
}

/** The resize that makes a picture enlarged `factor` times already the size set. */
function resizeValues(set: SizeSet, factor: number): Record<string, unknown> {
  switch (set.by) {
    case 'scale':
      return { mode: 'scale', scale: set.scale / factor };
    case 'width':
      return { mode: 'width', width: Math.round(set.width) };
    case 'height':
      return { mode: 'height', height: Math.round(set.height) };
    case 'free':
      return {
        mode: 'exact',
        width: Math.round(set.width),
        height: Math.round(set.height),
        fill: set.fill,
        ...(set.background ? { background: set.background } : {}),
      };
  }
}

/**
 * What `sizing` comes to from `original`: its size, whether it can be made
 * where `fits` says how large a picture may be, and its steps. The model
 * makes 2× up to twice the size and 4× past it, in one piece that must fit
 * too; what is left is a resize. A size in pixels, or with the ratio let
 * go, always keeps its resize, so it holds when the photo is cropped or
 * framed later; only 200% and 400% are the model's alone.
 */
export function imageSizePlan(
  original: Size,
  sizing: ImageSizing,
  fits: (size: Size) => boolean,
): ImageSizePlan {
  const growth = growthOf(sizing.size, original);
  const plan: ImageSizePlan = {
    size: { width: 0, height: 0 },
    problem: null,
    grows: growth > 1,
    factor: 0,
    limit: null,
    beyond: false,
    steps: [],
  };
  const rest = resizeValues(sizing.size, 1);
  const asked = [rest.scale, rest.width, rest.height].filter(
    (each) => each !== undefined,
  );
  if (!asked.every((each) => Number(each) > 0)) {
    return { ...plan, problem: 'empty', grows: false };
  }
  const size = sizeAfter(original, [{ kind: 'resize', props: rest }]);
  plan.size = size;
  // Past the most a resize takes, its layer would hold less than was asked.
  const cut =
    Number(rest.width ?? 0) > size.width ||
    Number(rest.height ?? 0) > size.height;
  if (cut || !fits(size)) return { ...plan, problem: 'too-large' };
  if (size.width === original.width && size.height === original.height) {
    return { ...plan, grows: false };
  }
  let made: 0 | 2 | 4 = 0;
  if (growth > 1) {
    const holds = (times: number) =>
      fits({ width: original.width * times, height: original.height * times });
    made = growth > 2 ? 4 : 2;
    if (made === 4 && !holds(4)) {
      made = 2;
      plan.limit = 'two';
    }
    if (made === 2 && !holds(2)) {
      made = 0;
      plan.limit = 'none';
    }
    plan.beyond = growth > 4;
  }
  if (!sizing.ai || !made) {
    const { smoothing, reduceNoise } = sizing;
    plan.steps = [[RESIZE_TOOL, { ...rest, smoothing, reduceNoise }]];
    return plan;
  }
  plan.factor = made;
  plan.steps = [[UPSCALE_TOOL, { factor: String(made) }]];
  if (sizing.size.by !== 'scale' || growth !== made) {
    plan.steps.push([
      RESIZE_TOOL,
      { ...resizeValues(sizing.size, made), smoothing: 'automatic' },
    ]);
  }
  return plan;
}

/**
 * Sets the photo's image size: its size steps replaced by those that make
 * `sizing` (none at its original size), after the other canvas steps; the
 * selection stays. What is kept in the canvas's pixels (pages, guides,
 * slices, counts, the perspective grid, the bleed) goes with the picture.
 * `sizing` null leaves the size; `ppi`, when given, is the document's
 * resolution. One edit; null when nothing changes or it can't be made.
 */
export function setImageSize(
  photo: PhotoDocument,
  original: Size,
  sizing: ImageSizing | null,
  { fits, ppi }: { fits: (size: Size) => boolean; ppi?: number },
): Edit | null {
  let { steps, layout } = photo;
  if (sizing) {
    const plan = imageSizePlan(original, sizing, fits);
    if (plan.problem) return null;
    const [start, end] = sizingSpan(photo);
    const made = plan.steps.flatMap(([toolId, values]) => {
      const tool = getTool(toolId);
      return tool ? [toolStep(tool, values, [])] : [];
    });
    const said = (list: readonly Step[]) =>
      stableStringify(
        list.map((step) => [step.toolId, step.enabled, stepLayers(step)]),
      );
    if (said(photo.steps.slice(start, end)) !== said(made)) {
      const from = sizeAfter(original, layersIn(photo));
      const by = {
        x: plan.size.width / from.width,
        y: plan.size.height / from.height,
      };
      steps = [...steps.slice(0, start), ...made, ...steps.slice(end)];
      if (by.x !== 1 || by.y !== 1) {
        steps = scaledArtboards(steps, by);
        layout = layout && mapLayout(layout, scaleAffine(by.x, by.y), from);
      }
    }
  }
  if (ppi !== undefined) {
    layout = setMeasure({ ...photo, layout }, { ppi })?.layout ?? layout;
  }
  if (steps === photo.steps && layout === photo.layout) return null;
  return {
    label: 'Image size',
    steps,
    selection: photo.selection,
    ...(layout !== photo.layout ? { layout } : {}),
    result: undefined,
  };
}

/**
 * Adds a canvas step before the photo's size steps (after its other canvas
 * steps when it has none), selected: the size set stays the finished one.
 */
export const insertBeforeSizing = (
  photo: PhotoDocument,
  toolId: string,
  others: string[],
  values?: FormValues,
): Edit<string> | null =>
  insertStep(
    { ...photo, selection: { kind: 'output' } },
    { toolId, index: sizingSpan(photo)[0], values, others },
  );
