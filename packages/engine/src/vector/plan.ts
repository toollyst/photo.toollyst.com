import { isFullRange } from '../core/color/blend-if';
import type { PathData } from '../core/path/vector-path';
import { movesPicture } from '../core/place/placement';
import type { LayerData, Placement, Rect } from '../core/types';
import { getLayerSpec } from '../layers';
import { layerSchema } from '../layers/define';
import { PICTURE_MASKS } from '../layers/mask';
import { blendIfOf, isStyled, knockoutOf } from '../layers/style';
import { saidMarks } from '../layers/vector';
import type { StepJob } from '../render/protocol';
import { normalizeProps } from '../schema';

/*
 * How a photo's steps go into a vector file (SVG; each format is a writer
 * over this plan, see `render/export/vector-file.ts`). From the top down,
 * every layer
 * that only draws over what is under it, in the normal way, stays a part of
 * its own: vector artwork as vectors, anything else (text, a picture, brush
 * strokes, a board with effects or a layer style on it) as a see-through picture of only that
 * layer. The first one that changes what is under it (an adjustment, a
 * filter, a blend mode, a crop) and everything below it are one picture.
 * What is vector artwork is the kind's to say (`vector` on its spec). Some
 * kinds load what they draw (text: its letters' outlines, from its font's
 * files); when that fails, the worker draws the layer as a picture.
 */

/**
 * A layer of a step, with what the step carries of the other layers it
 * draws (`StepJob.clips`): a brush's artwork is drawn from them.
 */
export type RefLayer = LayerData & { refs?: StepJob['clips'] };

/**
 * A mask a vector file can say: a vector mask as a clip path, or a clipping
 * mask by vector layers as a mask of what they draw (their alpha, opacity
 * and all).
 */
type VectorClip =
  /** In 0–1 units of the picture, filled nonzero. */
  | { type: 'path'; path: PathData }
  /** The layers it clips by, with the opacity they are drawn at (0–100). */
  | { type: 'layers'; opacity: number; layers: RefLayer[] };

/** A layer on a board, with its own mask when it has one a file can say. */
export type BoardLayer = RefLayer & { clip?: VectorClip };

type PlanPart =
  /** Step `index`'s one vector layer. */
  | { type: 'vector'; layer: RefLayer; index: number; clip?: VectorClip }
  /** A board (steps `start`–`end`) of vector layers only, with the board's opacity. */
  | {
      type: 'group';
      opacity: number;
      layers: BoardLayer[];
      start: number;
      end: number;
      clip?: VectorClip;
    }
  /** Steps `start`–`end` (one step or a whole board) drawn on a clear picture. */
  | { type: 'picture'; start: number; end: number };

/** A part that stays vectors (see `drawPart`). */
export type VectorPart = Exclude<PlanPart, { type: 'picture' }>;

export type VectorPlan = {
  /** The last step in the picture at the bottom; −1 is the source. */
  base: number;
  /**
   * The bottom part hides that picture (an opaque fill over all of it):
   * the file needs none. Its size is still the picture's.
   */
  covered?: true;
  /** From the bottom up. */
  parts: PlanPart[];
};

const propsOf = (layer: LayerData) => {
  const spec = getLayerSpec(layer.kind);
  return spec
    ? (normalizeProps(layerSchema(spec), layer.props) as Record<
        string,
        unknown
      >)
    : null;
};

/** Changes no pixels: encoding settings. */
const isOutput = (layer: LayerData) =>
  getLayerSpec(layer.kind)?.role === 'output';

/**
 * Draws only over what is under it, normally, so drawn alone on a clear
 * picture it is what it adds. A mask the cutout model makes reads the
 * picture under it, so it is not.
 */
function drawsOver(layer: LayerData) {
  const spec = getLayerSpec(layer.kind);
  if (spec?.role !== 'pixel' || !spec.overlay) return false;
  const props = propsOf(layer);
  return (
    props?.blend === 'source-over' &&
    !PICTURE_MASKS.includes(String(props.mask))
  );
}

/**
 * The step's one layer that draws, when it is one a vector file keeps,
 * with the other layers it draws (a brush's artwork).
 */
function vectorOf(job: StepJob): RefLayer | null {
  const drawing = job.layers.filter((layer) => !isOutput(layer));
  if (drawing.length !== 1) return null;
  const [layer] = drawing;
  if (!drawsOver(layer)) return null;
  const props = propsOf(layer);
  if (props?.mask !== 'none') return null;
  const vector = getLayerSpec(layer.kind)?.vector;
  const isVector = (id: string) => isVectorArt(job.clips?.[id]);
  if (!vector || !(vector.can?.(props, isVector) ?? true)) return null;
  return job.clips ? { ...layer, refs: job.clips } : layer;
}

/**
 * Whether the steps that draw a layer (a brush's artwork) are vector
 * artwork drawn from their props alone (shapes and paths, not text, whose
 * outlines load) in flat colors, all of it, so they can be bent as
 * vectors. Gradients, patterns and freeform fills are bent as a picture.
 * What an opaque fill hides (`covered`) is not drawn, so it doesn't count.
 */
export function isVectorArt(jobs: StepJob[] | undefined): boolean {
  if (!jobs?.length) return false;
  const plan = vectorPlan(jobs);
  return (
    (plan.base === -1 || !!plan.covered) &&
    plan.parts.length > 0 &&
    plan.parts.every(
      (part) =>
        part.type !== 'picture' &&
        !part.clip &&
        (part.type === 'vector' ? [part.layer] : part.layers).every(
          (layer: BoardLayer) =>
            drawn(layer) && !layer.clip && paintsFlat(layer),
        ),
    )
  );
}

/** Any size: what a layer's marks paint with does not depend on it. */
const SOME_SIZE = { width: 1000, height: 1000 };

/**
 * Whether a layer's vector marks paint flat colors only, which a brush can
 * bend and recolor as vectors (not a gradient, a pattern or a freeform
 * fill, nor what only the canvas paints).
 */
function paintsFlat(layer: LayerData) {
  const vector = getLayerSpec(layer.kind)?.vector;
  const props = propsOf(layer);
  if (!vector || !props) return false;
  return saidMarks(vector.draw(props, SOME_SIZE).marks).every(
    (mark) =>
      !mark.painted &&
      (mark.fill.type === 'color' || mark.fill.type === 'none') &&
      !mark.stroke?.gradient,
  );
}

/**
 * Vector artwork drawn from its props alone: what a clip can be made of,
 * and what can be clipped. Text, whose outlines load, is a picture there.
 */
function drawn(layer: LayerData) {
  const vector = getLayerSpec(layer.kind)?.vector;
  return !!vector && !vector.load;
}

/**
 * A layer's mask as a vector file says it, when it can: a vector mask, or
 * a clip by vector layers alone, either hard and not inverted. Null
 * otherwise.
 */
function clipOf(
  props: Record<string, unknown>,
  clips: StepJob['clips'],
): VectorClip | null {
  if (
    Number(props.maskFeather) > 0 ||
    props.maskInvert === true ||
    Number(props.maskDensity ?? 100) < 100 ||
    props.maskLuminance === true
  ) {
    return null;
  }
  if (props.mask === 'path') {
    return { type: 'path', path: props.maskPath as PathData };
  }
  const jobs = props.mask === 'layer' ? clips?.[String(props.maskLayer)] : null;
  if (!jobs?.length) return null;
  if (jobs[0].board) {
    const part = boardPart(jobs, 0, jobs.length - 1);
    return part?.type === 'group' &&
      !part.clip &&
      part.layers.every((layer) => drawn(layer) && !layer.clip)
      ? { type: 'layers', opacity: part.opacity, layers: part.layers }
      : null;
  }
  const layer = jobs.length === 1 ? vectorOf(jobs[0]) : null;
  return layer && drawn(layer)
    ? { type: 'layers', opacity: 100, layers: [layer] }
    : null;
}

/** The step as a vector part: its layer, and its mask when it can be said. */
function vectorPart(job: StepJob, index: number): PlanPart | null {
  const plain = vectorOf(job);
  if (plain) return { type: 'vector', layer: plain, index };
  const drawing = job.layers.filter((layer) => !isOutput(layer));
  if (drawing.length !== 1) return null;
  const [layer] = drawing;
  if (!drawn(layer) || !drawsOver(layer)) return null;
  const props = propsOf(layer);
  const can = getLayerSpec(layer.kind)?.vector?.can;
  if (!props || !(can?.(props, (id) => isVectorArt(job.clips?.[id])) ?? true)) {
    return null;
  }
  const clip = clipOf(props, job.clips);
  const refs = job.clips ? { refs: job.clips } : {};
  return clip
    ? { type: 'vector', layer: { ...layer, ...refs }, index, clip }
    : null;
}

/** Index of the first step of the board that step `index` is on. */
function boardStart(jobs: StepJob[], index: number) {
  let start = index;
  while (start > 0 && jobs[start - 1].board === jobs[index].board) start--;
  return start;
}

/** A board, whole, as one part; `null` when it changes what is under it. */
function boardPart(
  jobs: StepJob[],
  start: number,
  end: number,
): PlanPart | null {
  const first = jobs[start];
  if (first.boardFrom === 'below') return null;
  const own = first.layers[0];
  const props = own?.kind === 'board' ? propsOf(own) : null;
  if (props?.blend !== 'source-over') return null;
  if (PICTURE_MASKS.includes(String(props.mask))) return null;
  // Blend If on what is under it changes what is under it.
  const blendIf = props ? blendIfOf(props) : null;
  if (blendIf && !isFullRange(blendIf.under)) return null;
  // So does a knockout layer, or a Deep one in it (cut through to the photo).
  const deep = jobs
    .slice(start, end + 1)
    .some((job) =>
      job.layers.some(
        (layer) => layer.kind === 'board' && knockoutOf(layer.props) === 'deep',
      ),
    );
  if ((props && knockoutOf(props)) || deep) return null;
  // A layer style (shadows, glows, a stroke from what is drawn), or Blend
  // If on its own pixels, is pixels.
  // So is one moved or bent as a whole (a smart object's transform).
  const placement = props?.placement as Placement | undefined;
  // A layer in it (a board in the board) draws as one picture there.
  const nests = jobs.slice(start, end + 1).some((job) => job.nested?.length);
  if (
    isStyled(props) ||
    blendIf ||
    nests ||
    (placement && movesPicture(placement, props?.source as Rect | undefined))
  ) {
    return { type: 'picture', start, end };
  }
  const items = jobs.slice(start, end + 1).filter((job) => job.enabled);
  const layers: BoardLayer[] = [];
  for (const job of items) {
    const drawing = job.layers.filter(
      (layer) => layer.kind !== 'board' && !isOutput(layer),
    );
    if (!drawing.length) continue;
    // A vector mask (or a clip by vector layers) goes round it alone.
    const part = vectorPart({ ...job, layers: drawing }, 0);
    if (part?.type !== 'vector') return { type: 'picture', start, end };
    layers.push(part.clip ? { ...part.layer, clip: part.clip } : part.layer);
  }
  const group = {
    type: 'group' as const,
    opacity: Number(props.opacity),
    layers,
    start,
    end,
  };
  if (props.mask === 'none') return group;
  const clip = clipOf(props, first.clips);
  return clip ? { ...group, clip } : { type: 'picture', start, end };
}

export function vectorPlan(jobs: StepJob[]): VectorPlan {
  const parts: PlanPart[] = [];
  let index = jobs.length - 1;
  while (index >= 0) {
    const job = jobs[index];
    if (job.board) {
      const start = boardStart(jobs, index);
      if (jobs[start].enabled) {
        const part = boardPart(jobs, start, index);
        if (!part) break;
        parts.unshift(part);
        if (
          part.type === 'group' &&
          !part.clip &&
          part.opacity === 100 &&
          part.layers.some((layer) => !layer.clip && hidesAll(layer))
        ) {
          return { base: start - 1, covered: true, parts };
        }
      }
      index = start - 1;
      continue;
    }
    const drawing = job.layers.filter((layer) => !isOutput(layer));
    if (job.enabled && drawing.length) {
      const vector = vectorPart(job, index);
      if (vector) {
        parts.unshift(vector);
        if (
          vector.type === 'vector' &&
          !vector.clip &&
          hidesAll(vector.layer)
        ) {
          return { base: index - 1, covered: true, parts };
        }
      } else if (drawing.every(drawsOver)) {
        parts.unshift({ type: 'picture', start: index, end: index });
      } else break;
    }
    index--;
  }
  return { base: index, parts };
}

/** Paints every pixel opaquely, at full opacity: nothing under it shows. */
function hidesAll(layer: LayerData): boolean {
  const props = propsOf(layer);
  return (
    !!props &&
    Number(props.opacity ?? 100) === 100 &&
    !!getLayerSpec(layer.kind)?.vector?.covers?.(props)
  );
}
