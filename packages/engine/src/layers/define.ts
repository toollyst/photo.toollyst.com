import type { Artboard, OutputSettings, Placement, Size } from '../core/types';
import { type PropSchema, type PropsOf, prop } from '../schema';
import { MASK_PROPS } from './mask';
import type { LayerOutline, VectorLayer } from './vector';

/**
 * - `pixel` changes pixels in place. Opacity and blend mode come for free.
 * - `geometry` changes the frame (crop, resize, rotate, border).
 * - `output` changes how the result is encoded, not its pixels.
 */
export type LayerRole = 'pixel' | 'geometry' | 'output';

export type LayerSpec<S extends PropSchema = PropSchema> = {
  kind: string;
  label: string;
  description: string;
  role: LayerRole;
  props: S;
  /**
   * On-canvas editing. Offered when the layer is the first in its step, so its
   * input is the step's input.
   */
  handles?:
    | { type: 'rect'; prop: string; aspect?: string }
    /** A `transform` prop, dragged over the result: move, resize, rotate. */
    | {
        type: 'transform';
        prop: string;
        /**
         * A `photos` prop. While the layer draws that picture whole (its
         * `fit` prop is `contain`), the box takes the picture's shape.
         */
        shapeOf?: string;
        /**
         * Width / height of what the layer draws in its box, when its props
         * alone tell (text). The box keeps that shape.
         */
        aspect?: (props: Record<string, unknown>) => number;
        /**
         * While `prop` is not `free` the layer sits in a fixed spot, drawn in
         * `box`. The box is still dragged; dragging sets `prop` to `free`.
         */
        anchor?: {
          prop: string;
          free: string;
          box: (
            props: Record<string, unknown>,
            image: Size,
          ) => Placement | null;
        };
      };
  /**
   * The renderer draws only the overlay, on a transparent canvas the size of
   * its input; the engine puts it over the input with the layer's opacity and
   * blend mode. Blend modes then touch only the overlay.
   */
  overlay?: boolean;
  /** A pixel layer's own default blend mode, when it is not Normal. */
  blendDefault?: (typeof BLEND_MODES)[number]['value'];
  /**
   * Loads a model or other large code the first time it runs. Previews that
   * run without being asked (the Samples tab) leave such layers out.
   */
  heavy?: boolean;

  /*
   * Capabilities: what the kind can do beyond drawing, said here once
   * rather than in lists of kinds elsewhere. Code asks the spec.
   */

  /** Written as vectors in vector files (SVG); see `layers/vector.ts`. */
  vector?: VectorLayer;
  /**
   * Its outline as a path in its box: Convert to path and Combine shapes
   * work on it, and it is vector artwork worth a vector file of its own.
   */
  outline?: LayerOutline;
  /**
   * Draws a picture in its box (`placement`): perspective corners and a
   * warp bend it.
   */
  picture?: true;
  /**
   * Content: added with no layer (board) selected, it gets a board of its
   * own rather than changing everything under it.
   */
  content?: true;
  /**
   * Retouching: strokes that copy, heal, fill or tone from the picture
   * under it (clone stamp, healing brush, content-aware fill, dodge and
   * burn).
   */
  retouch?: true;
};

/**
 * A layer kind's spec. Its type keeps what the spec says (its props and
 * capabilities), so kinds can be picked out by capability (`KindWith`).
 */
export const defineLayer = <
  const S extends PropSchema,
  const T extends LayerSpec<S>,
>(
  spec: T & LayerSpec<S>,
): T => spec;

export const BLEND_MODES = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'color-dodge', label: 'Color dodge' },
  { value: 'color-burn', label: 'Color burn' },
  { value: 'hard-light', label: 'Hard light' },
  { value: 'soft-light', label: 'Soft light' },
  { value: 'difference', label: 'Difference' },
  { value: 'exclusion', label: 'Exclusion' },
  { value: 'hue', label: 'Hue' },
  { value: 'saturation', label: 'Saturation' },
  { value: 'color', label: 'Color' },
  { value: 'luminosity', label: 'Luminosity' },
] as const;

/** Props every pixel layer has: how its result mixes with what is under it. */
export const COMMON_PIXEL_PROPS = {
  opacity: prop.number({
    label: 'Opacity',
    hint: 'How strongly this layer shows over what is under it.',
    default: 100,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
  }),
  blend: prop.select({
    label: 'Blend mode',
    default: 'source-over',
    options: BLEND_MODES,
  }),
} satisfies PropSchema;

/** Whether a layer takes a mask: pixel layers without an area of their own. */
export const isMaskable = (spec: LayerSpec) =>
  spec.role === 'pixel' && !('scope' in spec.props);

/** The full schema of a layer, including the common props its role adds. */
export function layerSchema(spec: LayerSpec): PropSchema {
  if (spec.role !== 'pixel') return spec.props;
  const common = spec.blendDefault
    ? {
        ...COMMON_PIXEL_PROPS,
        blend: { ...COMMON_PIXEL_PROPS.blend, default: spec.blendDefault },
      }
    : COMMON_PIXEL_PROPS;
  return isMaskable(spec)
    ? { ...spec.props, ...common, ...MASK_PROPS }
    : { ...spec.props, ...common };
}

/* Worker side */

/** Cut the output into a grid of separate files, e.g. carousel slides. */
export type SplitSettings = { columns: number; rows: number };

/** Also save the output as a PDF, with other photos as more pages. */
export type PdfSettings = {
  photos: string[];
  /** A key of PAGE_SIZES, or `fit` for pages the size of each photo. */
  size: string;
  orientation: string;
  margin: string;
  /** JPEG quality of the page images, 1–100. */
  quality: number;
};

export type RenderContext = {
  /** Set by `output` layers. The last one wins. */
  output: OutputSettings | null;
  /** Set by a `split` layer. The last one wins. */
  split: SplitSettings | null;
  /** Set by a `pdf` layer. The last one wins. */
  pdf: PdfSettings | null;
  /**
   * Set by an `artboards` layer, in pixels of this picture: the pages it
   * saves as. The last one wins; with any, they win over a split.
   */
  artboards: Artboard[] | null;
  /**
   * The latest result of another photo in the workspace, or its source when
   * it has no steps yet. Draw it right away: it may be replaced after an await.
   */
  photo: (photoId: string) => ImageBitmap | null;
  /**
   * Pixels kept apart from the steps (an asset), decoded, or null when this
   * worker has none by that id. Draw them right away, before another await.
   */
  asset: (assetId: string) => Promise<ImageBitmap | null>;
  /**
   * Tells the user what a slow layer is doing, e.g. loading a model the first
   * time. Shown while the photo is being calculated.
   */
  status: (message: string) => void;
  /**
   * Pixels of this image per pixel of the full-size one: 1, or less in a
   * quick preview computed on a smaller copy. Layers multiply sizes given in
   * pixels by it, so a preview looks like the full-size result, only smaller.
   */
  scale: number;
  /**
   * On a layer (board), the picture under the layer; the input is then
   * only what is on the layer so far. Null elsewhere: the input is all of
   * it. Retouching reads it to copy from what shows.
   */
  under: ImageBitmap | null;
  /**
   * Another layer of this photo (a step or a layer's id its job carries),
   * drawn alone on a clear picture the input's size, hidden or not: what an
   * instance draws again. Null when the job carries no such layer. The
   * caller closes it.
   */
  layer: (id: string) => Promise<ImageBitmap | null>;
};

export type Raster = ImageBitmap | OffscreenCanvas;

export type LayerRenderer<S extends PropSchema> = (
  input: ImageBitmap,
  props: PropsOf<S>,
  context: RenderContext,
) => Raster | Promise<Raster>;
