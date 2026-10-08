import type { LayerData } from '../core/types';
import type { PathData } from '../core/vector-path';
import { getLayerSpec } from '../layers';
import { layerSchema } from '../layers/define';
import { MODEL_MASKS } from '../layers/mask';
import { isOutlinable } from '../layers/text/outline';
import type { StepJob } from '../render/protocol';
import { normalizeProps } from '../schema';
import { VECTOR_KINDS } from './vectors';

/*
 * How a photo's steps go into an SVG file. From the top down, every layer
 * that only draws over what is under it, in the normal way, stays a part of
 * its own: vector artwork as vectors, anything else (text, a picture, brush
 * strokes, a board with effects on it) as a see-through picture of only that
 * layer. The first one that changes what is under it (an adjustment, a
 * filter, a blend mode, a crop) and everything below it are one picture.
 * Text in a font whose files can be read is planned as vectors (its letters'
 * outlines); when they can't be made, the worker draws it as a picture.
 */

/**
 * A mask SVG can say: a vector mask as a clip path, or a clipping mask by
 * vector layers as a mask of what they draw (their alpha, opacity and all).
 */
export type SvgClip =
  /** In 0–1 units of the picture, filled nonzero. */
  | { type: 'path'; path: PathData }
  /** The layers it clips by, with the opacity they are drawn at (0–100). */
  | { type: 'layers'; opacity: number; layers: LayerData[] };

export type SvgPart =
  /** Step `index`'s one vector layer. */
  | { type: 'vector'; layer: LayerData; index: number; clip?: SvgClip }
  /** A board (steps `start`–`end`) of vector layers only, with the board's opacity. */
  | {
      type: 'group';
      opacity: number;
      layers: LayerData[];
      start: number;
      end: number;
      clip?: SvgClip;
    }
  /** Steps `start`–`end` (one step or a whole board) drawn on a clear picture. */
  | { type: 'picture'; start: number; end: number };

export type SvgPlan = {
  /** The last step in the picture at the bottom; −1 is the source. */
  base: number;
  /** From the bottom up. */
  parts: SvgPart[];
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
    props?.blend === 'source-over' && !MODEL_MASKS.includes(String(props.mask))
  );
}

/** The step's one layer that draws, when it is a vector SVG keeps. */
function vectorOf(job: StepJob): LayerData | null {
  const drawing = job.layers.filter((layer) => !isOutput(layer));
  if (drawing.length !== 1) return null;
  const [layer] = drawing;
  if (!drawsOver(layer)) return null;
  const props = propsOf(layer);
  if (props?.mask !== 'none') return null;
  if (VECTOR_KINDS.includes(layer.kind)) return layer;
  // Text, as its letters' outlines.
  return layer.kind === 'text' && isOutlinable(props) ? layer : null;
}

/** Vector artwork, not text: a clip by text is a picture. */
const drawn = (layer: LayerData) => VECTOR_KINDS.includes(layer.kind);

/**
 * A layer's mask as SVG says it, when it can: a vector mask, or a clip by
 * vector layers alone, either hard and not inverted. Null otherwise.
 */
function clipOf(
  props: Record<string, unknown>,
  clips: StepJob['clips'],
): SvgClip | null {
  if (Number(props.maskFeather) > 0 || props.maskInvert === true) return null;
  if (props.mask === 'path') {
    return { type: 'path', path: props.maskPath as PathData };
  }
  const jobs = props.mask === 'layer' ? clips?.[String(props.maskLayer)] : null;
  if (!jobs?.length) return null;
  if (jobs[0].board) {
    const part = boardPart(jobs, 0, jobs.length - 1);
    return part?.type === 'group' && !part.clip && part.layers.every(drawn)
      ? { type: 'layers', opacity: part.opacity, layers: part.layers }
      : null;
  }
  const layer = jobs.length === 1 ? vectorOf(jobs[0]) : null;
  return layer && drawn(layer)
    ? { type: 'layers', opacity: 100, layers: [layer] }
    : null;
}

/** The step as a vector part: its layer, and its mask when SVG can say it. */
function vectorPart(job: StepJob, index: number): SvgPart | null {
  const plain = vectorOf(job);
  if (plain) return { type: 'vector', layer: plain, index };
  const drawing = job.layers.filter((layer) => !isOutput(layer));
  if (drawing.length !== 1) return null;
  const [layer] = drawing;
  if (!VECTOR_KINDS.includes(layer.kind) || !drawsOver(layer)) return null;
  const props = propsOf(layer);
  const clip = props ? clipOf(props, job.clips) : null;
  return clip ? { type: 'vector', layer, index, clip } : null;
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
): SvgPart | null {
  const first = jobs[start];
  if (first.boardFrom === 'below') return null;
  const own = first.layers[0];
  const props = own?.kind === 'board' ? propsOf(own) : null;
  if (props?.blend !== 'source-over') return null;
  if (MODEL_MASKS.includes(String(props.mask))) return null;
  const items = jobs.slice(start, end + 1).filter((job) => job.enabled);
  const layers: LayerData[] = [];
  for (const job of items) {
    const drawing = job.layers.filter(
      (layer) => layer.kind !== 'board' && !isOutput(layer),
    );
    if (!drawing.length) continue;
    const vector = vectorOf({ ...job, layers: drawing });
    if (!vector) return { type: 'picture', start, end };
    layers.push(vector);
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

export function svgPlan(jobs: StepJob[]): SvgPlan {
  const parts: SvgPart[] = [];
  let index = jobs.length - 1;
  while (index >= 0) {
    const job = jobs[index];
    if (job.board) {
      const start = boardStart(jobs, index);
      if (jobs[start].enabled) {
        const part = boardPart(jobs, start, index);
        if (!part) break;
        parts.unshift(part);
      }
      index = start - 1;
      continue;
    }
    const drawing = job.layers.filter((layer) => !isOutput(layer));
    if (job.enabled && drawing.length) {
      const vector = vectorPart(job, index);
      if (vector) parts.unshift(vector);
      else if (drawing.every(drawsOver)) {
        parts.unshift({ type: 'picture', start: index, end: index });
      } else break;
    }
    index--;
  }
  return { base: index, parts };
}
