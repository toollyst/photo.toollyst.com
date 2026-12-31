import { mapPath, type PathData, pathExtent } from '../core/path/vector-path';
import { placementLinear } from '../core/place/placement';
import type { LayerData, Size } from '../core/types';
import { getLayerSpec } from '../layers';
import type { ArtMark, BrushArt, BrushArtLookup } from '../layers/brushes';
import { layerSchema } from '../layers/define';
import { PathRecorder } from '../layers/shape/to-path';
import {
  saidMarks,
  type VectorDrawing,
  type VectorMark,
} from '../layers/vector';
import type { StepJob } from '../render/protocol';
import { normalizeProps } from '../schema';
import {
  type BoardLayer,
  isVectorArt,
  type VectorPart,
  vectorPlan,
} from './plan';

/*
 * The plan's vector parts as what they draw (`VectorDrawing`, from each
 * kind's `vector`), whatever the format: every vector file's writer gets
 * these and only traces and paints them.
 */

/** A mask drawn: a vector mask (0–1 units of the picture), or vector layers. */
export type DrawnClip =
  | { type: 'path'; path: PathData }
  | { type: 'layers'; opacity: number; layers: LayerDrawing[] };

/**
 * A layer as vector artwork: what it draws, at its opacity (0–100), and
 * its own mask when it is on a board.
 */
export type LayerDrawing = {
  opacity: number;
  drawing: VectorDrawing;
  clip?: DrawnClip;
};

/** A vector part of the plan, drawn: what a format's writer writes. */
export type DrawnPart = {
  /** Its layers from the bottom up: the one layer, or what is on a board. */
  layers: LayerDrawing[];
  /** The board's opacity (0–100) around its layers; null for one layer. */
  board: number | null;
  /** Its mask, around all of it. */
  clip?: DrawnClip;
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

/**
 * A layer as vector artwork, in an image `image` pixels big. Null when its
 * kind is not vector artwork, it mixes in a way a vector file can't say (a
 * blend mode, a mask), or its kind loads what it draws and `loaded` is
 * missing (see `VectorLayer.load`). `art` finds the layers it draws (a
 * brush's artwork).
 */
export function layerDrawing(
  kind: string,
  raw: Record<string, unknown>,
  image: Size,
  loaded?: unknown,
  art?: BrushArtLookup,
): LayerDrawing | null {
  const spec = getLayerSpec(kind);
  const vector = spec?.vector;
  if (!spec || !vector) return null;
  if (vector.load && (loaded === undefined || loaded === null)) return null;
  const props = normalizeProps(layerSchema(spec), raw) as Record<
    string,
    unknown
  >;
  if (props.blend !== 'source-over' || props.mask !== 'none') return null;
  const drawing = vector.draw(props, image, loaded, art);
  return {
    opacity: Number(props.opacity),
    drawing: { ...drawing, marks: saidMarks(drawing.marks) },
  };
}

/** What a mark traces, as path data (pixels around its box's middle). */
export function markPath(mark: VectorMark): PathData {
  const recorder = new PathRecorder();
  mark.trace(recorder);
  return recorder.subpaths.filter((subpath) => subpath.points.length > 0);
}

/** Pixels around a drawing's box's middle in pixels of the picture. */
export function placedPath(drawing: VectorDrawing, path: PathData): PathData {
  const { place } = drawing;
  if (!place) return path;
  const [a, b, c, d] = placementLinear(place.placement);
  return mapPath(path, ({ x, y }) => ({
    x: a * x + c * y + place.cx,
    y: b * x + d * y + place.cy,
  }));
}

/**
 * The layers a brush draws as vector artwork, from the steps that draw them
 * (`jobs`, as a step carries them), in an image `image` pixels big: every
 * outline, placed on the picture, with its paint and opacity, and the box
 * around them all (its outlines' widths in it). Null when they are not all
 * shapes and paths (`isVectorArt`) or draw nothing: the brush then draws
 * them as a picture.
 */
export function vectorArt(
  jobs: StepJob[] | undefined,
  image: Size,
): BrushArt | null {
  if (!jobs || !isVectorArt(jobs)) return null;
  const marks: ArtMark[] = [];
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const part of vectorPlan(jobs).parts) {
    if (part.type === 'picture') return null;
    const board = part.type === 'group' ? part.opacity / 100 : 1;
    const layers = part.type === 'vector' ? [part.layer] : part.layers;
    for (const layer of layers) {
      const drawn = layerDrawing(
        layer.kind,
        layer.props,
        image,
        undefined,
        artFrom(layer.refs, image),
      );
      if (!drawn) return null;
      const opacity = (board * drawn.opacity) / 100;
      for (const mark of drawn.drawing.marks) {
        if (mark.painted) return null;
        const path = placedPath(drawn.drawing, markPath(mark));
        if (!path.length) continue;
        const extent = pathExtent(path);
        const reach = (mark.stroke?.width ?? 0) / 2;
        left = Math.min(left, extent.x - reach);
        top = Math.min(top, extent.y - reach);
        right = Math.max(right, extent.x + extent.width + reach);
        bottom = Math.max(bottom, extent.y + extent.height + reach);
        marks.push({
          path,
          fill: mark.fill,
          fillRule: mark.fillRule ?? 'nonzero',
          ...(mark.stroke ? { stroke: mark.stroke } : {}),
          opacity: opacity * (mark.mix?.opacity ?? 1),
        });
      }
    }
  }
  if (!marks.length || !(right > left) || !(bottom > top)) return null;
  return {
    bounds: { x: left, y: top, width: right - left, height: bottom - top },
    marks,
  };
}

/** A brush's artwork, by id, from what a step carries: vectors or nothing. */
export function artFrom(
  refs: StepJob['clips'] | undefined,
  image: Size,
): BrushArtLookup | undefined {
  if (!refs) return undefined;
  const found = new Map<string, BrushArt | null>();
  return (id) => {
    if (!found.has(id)) found.set(id, vectorArt(refs[id], image));
    return found.get(id) ?? null;
  };
}

/**
 * What a layer's kind loads to draw it (text: its outlines); undefined when
 * it loads nothing, null when that failed.
 */
async function loadFor(layer: LayerData, image: Size): Promise<unknown> {
  const load = getLayerSpec(layer.kind)?.vector?.load;
  if (!load) return undefined;
  const props = propsOf(layer);
  return props ? ((await load(props, image)) ?? null) : null;
}

/**
 * A vector part drawn, with what its layers load loaded here. Null when
 * some could not be (a font's files did not load, a letter it lacks): the
 * part then goes in as a picture.
 */
export async function drawPart(
  part: VectorPart,
  image: Size,
): Promise<DrawnPart | null> {
  const layers: BoardLayer[] =
    part.type === 'vector' ? [part.layer] : part.layers;
  const drawings: LayerDrawing[] = [];
  for (const each of layers) {
    // A clipped vector's mask goes around it; what is in it draws unmasked.
    const own = part.type === 'vector' ? part.clip : each.clip;
    const layer = own
      ? { ...each, props: { ...each.props, mask: 'none' } }
      : each;
    const loaded = await loadFor(layer, image);
    if (loaded === null) return null;
    const drawn = layerDrawing(
      layer.kind,
      layer.props,
      image,
      loaded,
      artFrom(each.refs, image),
    );
    if (!drawn) continue;
    drawings.push(
      own && part.type === 'group'
        ? { ...drawn, clip: drawnClip(own, image) }
        : drawn,
    );
  }
  const { clip } = part;
  return {
    layers: drawings,
    board: part.type === 'group' ? part.opacity : null,
    ...(clip ? { clip: drawnClip(clip, image) } : {}),
  };
}

/** A plan's mask as it draws: its path, or the layers it clips by drawn. */
function drawnClip(
  clip: NonNullable<BoardLayer['clip']>,
  image: Size,
): DrawnClip {
  return clip.type === 'path'
    ? clip
    : {
        type: 'layers',
        opacity: clip.opacity,
        layers: clip.layers.flatMap(
          (layer) =>
            layerDrawing(
              layer.kind,
              layer.props,
              image,
              undefined,
              artFrom(layer.refs, image),
            ) ?? [],
        ),
      };
}
