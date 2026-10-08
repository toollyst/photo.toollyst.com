import type { LayerData, Size } from '../core/types';
import type { PathData } from '../core/vector-path';
import { getLayerSpec } from '../layers';
import { layerSchema } from '../layers/define';
import type { VectorDrawing } from '../layers/vector';
import { normalizeProps } from '../schema';
import type { VectorPart } from './plan';

/*
 * The plan's vector parts as what they draw (`VectorDrawing`, from each
 * kind's `vector`), whatever the format: every vector file's writer gets
 * these and only traces and paints them.
 */

/** A layer as vector artwork: what it draws, at its opacity (0–100). */
export type LayerDrawing = { opacity: number; drawing: VectorDrawing };

/** A vector part of the plan, drawn: what a format's writer writes. */
export type DrawnPart = {
  /** Its layers from the bottom up: the one layer, or what is on a board. */
  layers: LayerDrawing[];
  /** The board's opacity (0–100) around its layers; null for one layer. */
  board: number | null;
  /** Its mask: a vector mask (0–1 units of the picture), or vector layers. */
  clip?:
    | { type: 'path'; path: PathData }
    | { type: 'layers'; opacity: number; layers: LayerDrawing[] };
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
 * missing (see `VectorLayer.load`).
 */
export function layerDrawing(
  kind: string,
  raw: Record<string, unknown>,
  image: Size,
  loaded?: unknown,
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
  return {
    opacity: Number(props.opacity),
    drawing: vector.draw(props, image, loaded),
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
  const layers = part.type === 'vector' ? [part.layer] : part.layers;
  const drawings: LayerDrawing[] = [];
  for (const each of layers) {
    // A clipped vector's mask goes around it; what is in it draws unmasked.
    const layer =
      part.clip && part.type === 'vector'
        ? { ...each, props: { ...each.props, mask: 'none' } }
        : each;
    const loaded = await loadFor(layer, image);
    if (loaded === null) return null;
    const drawn = layerDrawing(layer.kind, layer.props, image, loaded);
    if (drawn) drawings.push(drawn);
  }
  const { clip } = part;
  return {
    layers: drawings,
    board: part.type === 'group' ? part.opacity : null,
    ...(clip
      ? {
          clip:
            clip.type === 'path'
              ? clip
              : {
                  type: 'layers' as const,
                  opacity: clip.opacity,
                  layers: clip.layers.flatMap(
                    (layer) =>
                      layerDrawing(layer.kind, layer.props, image) ?? [],
                  ),
                },
        }
      : {}),
  };
}
