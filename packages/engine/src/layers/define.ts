import { BLEND_MODES, CANVAS_BLEND_MODES } from '../core/color/blend-modes';
import type { Homography } from '../core/place/placement';
import type {
  Artboard,
  OutputSettings,
  PartOf,
  Placement,
  Size,
} from '../core/types';
import type { Asker } from '../render/models/answering';
import type { PixelBox } from '../retouch/pixels';
import { type PropSchema, type PropsOf, prop } from '../schema';
import type { BrushArt } from './brushes';
import { MASK_PROPS } from './mask';
import type { LayerOutline, VectorLayer } from './vector';
import { WRAP_PROPS } from './wrap-props';

/**
 * - `pixel` changes pixels in place. Opacity and blend mode come for free.
 * - `geometry` changes the frame (crop, resize, rotate, border).
 * - `output` changes how the result is encoded, not its pixels.
 */
export type LayerRole = 'pixel' | 'geometry' | 'output';

/** A place on the picture a layer holds as two props, % across and down. */
export type HandlePoint = {
  x: string;
  y: string;
  /** What is there, in English. */
  label: string;
  /** When it is there; always when left out. */
  visible?: (props: Record<string, unknown>) => boolean;
  /**
   * A line shown with it: from another place (its two props) to this one,
   * or an arrow from this one to the picture's middle, where only the
   * direction counts.
   */
  line?: { x: string; y: string } | 'to-middle';
};

/** Whether a place is there with a layer's values; always when left out. */
type Shown = { visible?: (props: Record<string, unknown>) => boolean };

/** A corner of what a layer draws in its box, and how round it is. */
export type RoundedCorner = {
  /** Which it is, in English. */
  label: string;
  /** Where it is, in pixels from the box's corner. */
  at: { x: number; y: number };
  /** The way in from it, one pixel long. */
  inward: { x: number; y: number };
  /** How far in the middle of its rounding is, for a radius of one pixel. */
  reach: number;
  /** How round it is, % of the box's shorter side, and the most it can be. */
  round: number;
  most: number;
  /** What is set to round it by so much with those that are as it, and by itself; `alone` left out: it is always one of them. */
  all: (round: number) => Record<string, unknown>;
  alone?: (round: number) => Record<string, unknown>;
};

/**
 * What a layer's values draw on the picture, dragged there: props by name.
 * The stage draws and drags each by what it is, never by the layer's kind.
 */
export type StagePlace = Shown & {
  /** What is there, in English. */ label: string;
} /** `within`: dragged no further than the picture's edges. */ & (
    | ({ type: 'point'; within?: true } & Pick<HandlePoint, 'x' | 'y' | 'line'>)
    /**
     * A sharp zone and how far past it the rest takes to be all of it, in %
     * of the shorter side, turned `angle` degrees round `x`, `y`: a band
     * across the picture, or, with `stretch` (its width to its height, %),
     * an ellipse.
     */
    | {
        type: 'zone';
        x: string;
        y: string;
        angle: string;
        sharp: string;
        fade: string;
        stretch?: string;
      }
    /** A way and how far along it (% of the shorter side), degrees counterclockwise from the right: an arrow about the picture's middle. */
    | { type: 'way'; angle: string; length: string }
    /** A turn round `x`, `y` through `turn` degrees. */
    | { type: 'turn'; x: string; y: string; turn: string }
    /** A line through `x`, `y` across the whole picture, `angle` degrees clockwise from across. */
    | { type: 'axis'; x: string; y: string; angle: string }
    /**
     * A `line` prop, each end where it is put. `joined`: another line whose
     * start, where the two meet, goes along with its own. `beside`: a number
     * that is told by a third place, pulled there.
     */
    | {
        type: 'ends';
        line: string;
        joined?: string;
        beside?: {
          prop: string;
          label: string;
          at: (
            props: Record<string, unknown>,
            image: Size,
          ) => { x: number; y: number } | null;
          value: (
            props: Record<string, unknown>,
            image: Size,
            at: { x: number; y: number },
          ) => number;
        };
      }
    /** The room between the copies of what is on its layer, across and down (% of the shorter side). */
    | {
        type: 'spacing';
        across: string;
        down: string;
        columns: string;
        rows: string;
      }
    /** Corners rounded by a place inside each, pulled in from it. */
    | {
        type: 'corners';
        /** The transform prop its box is. */
        box: string;
        of: (props: Record<string, unknown>, box: Size) => RoundedCorner[];
      }
    /**
     * A piece of the ellipse its box holds: where on its edge it begins and
     * where it ends, degrees counterclockwise from the right; all of it when
     * the two are one place.
     */
    | { type: 'arc'; box: string; start: string; end: string }
    /** A `pins` prop: places, each with how much, 0–100. */
    | { type: 'pins'; prop: string }
    /** A `path` prop over the whole picture; `oneWay`: which way its lines go is seen. */
    | {
        type: 'path';
        prop: string;
        oneWay?: (props: Record<string, unknown>) => boolean;
      }
  );

export type LayerSpec<S extends PropSchema = PropSchema> = {
  kind: string;
  label: string;
  description: string;
  role: LayerRole;
  props: S;
  /**
   * The select prop that says what the layer does, when each of its options
   * is a thing of its own to people (Mosaic, Stained glass): the Add sheet
   * offers one each, and a layer is called by the one it has.
   */
  variants?: string;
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
      }
    /** Places on the picture held in pairs of % props, dragged over the result. */
    | { type: 'points'; points: readonly HandlePoint[] };
  /** What is dragged over the result besides, with a frame or without. */
  places?: readonly StagePlace[];
  /**
   * The renderer draws only the overlay, on a transparent canvas the size of
   * its input; the engine puts it over the input with the layer's opacity and
   * blend mode. Blend modes then touch only the overlay.
   */
  overlay?: boolean;
  /**
   * The renderer reads the layer's mask itself and draws past it (the patch
   * that also fills where a thing was moved from): the engine then puts the
   * overlay on with its opacity and blend, but not the mask.
   */
  ownMask?: true;
  /**
   * Its mask isn't where it shows but what it works on: the holes it fills
   * from around them, the edge whose color it takes. Part of it taken away
   * doesn't hide that part of the layer, so the mask tool leaves it alone.
   */
  maskIsInput?: true;
  /** A pixel layer's own default blend mode, when it is not Normal. */
  blendDefault?: (typeof BLEND_MODES)[number]['value'];
  /**
   * Loads a model or other large code the first time it runs. Previews that
   * run without being asked (the Samples tab) leave such layers out. A
   * function when only some of its values do (a blur by depth).
   */
  heavy?: boolean | ((props: Record<string, unknown>) => boolean);
  /**
   * It goes through its photos a few at a time (`RenderContext.shots`), so
   * none is read before it asks: a hundred take no more memory than a few.
   */
  oneByOne?: boolean;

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
  /**
   * Moves the picture under it by hand (liquify, puppet pins, perspective
   * planes): it lies with the retouching, under what corrects the photo.
   */
  moves?: true;
  /**
   * On a layer (a board), what it draws comes from what is under that
   * layer too (a light wrap, a clone stamp sampling all), not only from
   * what is on it: always, or with some of its values.
   */
  seesThrough?: true | ((props: Record<string, unknown>) => boolean);
  /**
   * Its values filled solid, when its fill is seen through in part: what a
   * layer's stroke goes round. Null when it is solid as it is.
   */
  filledSolid?: (
    props: Record<string, unknown>,
  ) => Record<string, unknown> | null;
  /**
   * What it draws, with some of its values, is only laid over what is
   * there, stroke by stroke: many of a layer's are drawn on one canvas
   * (`RenderContext.onto`), not each on its own and that over the last.
   */
  laysOver?: (props: Record<string, unknown>) => boolean;
  /**
   * It changes how what is under it looks (color, light, texture) and
   * leaves every thing where it is: what the photo shows, and how far each
   * of its things is, is still the same. A kind that doesn't say so may
   * put something there, take it away or move it.
   */
  keepsScene?: true;
  /**
   * Geometry: the size it makes of an `input`-sized picture at full size,
   * from its values alone, without drawing (the sums its renderers use),
   * so an edit that writes pixels knows the canvas before the worker has
   * drawn it (`layerSize`). Null, or left out, when only drawing tells:
   * what Trim cuts, where a subject is, how shots line up.
   */
  size?(input: Size, props: PropsOf<S>): Size | null;
  /**
   * A pixel layer that moves the picture under it (a lens undone): whether
   * it does with these values.
   */
  bends?(props: Record<string, unknown>): boolean;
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

export { BLEND_MODES, CANVAS_BLEND_MODES };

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

/** Each spec's full schema, made once: every layer of a document reads it. */
const schemas = new WeakMap<LayerSpec, PropSchema>();

/** The full schema of a layer, including the common props its role adds. */
export function layerSchema(spec: LayerSpec): PropSchema {
  let schema = schemas.get(spec);
  if (!schema) {
    schema = fullSchema(spec);
    schemas.set(spec, schema);
  }
  return schema;
}

function fullSchema(spec: LayerSpec): PropSchema {
  if (spec.role !== 'pixel') return spec.props;
  const common = spec.blendDefault
    ? {
        ...COMMON_PIXEL_PROPS,
        blend: { ...COMMON_PIXEL_PROPS.blend, default: spec.blendDefault },
      }
    : COMMON_PIXEL_PROPS;
  const wrap = isWrapping(spec) ? WRAP_PROPS : {};
  return isMaskable(spec)
    ? { ...spec.props, ...common, ...MASK_PROPS, ...wrap }
    : { ...spec.props, ...common, ...wrap };
}

/** Whether text can wrap around a layer: one with content, in a box. */
export const isWrapping = (spec: LayerSpec) =>
  spec.content === true && spec.props.placement?.type === 'transform';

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
  /** Pixels an inch of a page the same as the photo (the document's); 96 when none. */
  ppi?: number;
};

/** Other photos read only while they are wanted. */
export type Shots = {
  /** How large its latest result is; null when it isn't open. */
  size: (photoId: string) => Promise<Size | null>;
  /** Rows `from` up to `to` of it alone, the caller's to close; null when it isn't open. */
  rows: (
    photoId: string,
    from: number,
    to: number,
  ) => Promise<ImageBitmap | null>;
  /** Reads a photo's latest result and holds it till `done`; null when it isn't open. */
  take: (photoId: string) => Promise<ImageBitmap | null>;
  /** It is not wanted for now. */
  done: (photoId: string) => void;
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
  /** The photos of a layer that goes through them a few at a time (`oneByOne`); left out for the others. */
  shots?: Shots;
  /** Hears which of those photos the layer found no place for. */
  leftOut?: (photoIds: string[]) => void;
  /**
   * Where another photo's own picture lies on that result: places (0–1) on
   * the one to places on the other, and how large that is. Null when only
   * drawing tells.
   */
  photoLies?: (
    photoId: string,
  ) => { map: LayerScene['map']; size: Size } | null;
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
   * How far a long layer is, in pieces done of all of them (a model's
   * tiles), and the seconds left once that can be told: shown with its
   * status (`message`, when it is another now) and told to agents waiting
   * on it.
   */
  progress: (
    done: number,
    total: number,
    left?: number,
    message?: string,
  ) => void;
  /**
   * Throws when what this layer computes is no longer wanted: its values
   * changed, it was removed, or the photo closed. A long layer calls it
   * between pieces, so a replaced computation stops instead of running to
   * its end; a layer that only changed above it keeps going.
   */
  check: () => void;
  /**
   * Pixels of this image per pixel of the full-size one: 1, or less in a
   * quick preview computed on a smaller copy. Layers multiply sizes given in
   * pixels by it, so a preview looks like the full-size result, only smaller.
   */
  scale: number;
  /**
   * Set when the input is only a part of the picture at full size (what is
   * on the screen at 100 % and over, `render/screen/part.ts`), for the kinds
   * `render/screen/part-rules.ts` says may be drawn so: where it lies. `overall`
   * is a smaller copy of the whole input, for what is judged over all of
   * it; `from` the whole input itself, for the first layer drawn so.
   * `once`: it isn't drawn again as a value is dragged, so nothing worked
   * out of it is worth keeping.
   */
  part?: PartOf & {
    overall: ImageBitmap | null;
    from: ImageBitmap | null;
    once?: boolean;
  };
  /**
   * Where a kind that only lays things over what is there (`laysOver`)
   * draws, among others on one canvas; on one of its own when left out.
   */
  onto?: OffscreenCanvasRenderingContext2D;
  /** The open photo it is drawn for, when it is, for a layer whose work goes on past one drawing. */
  desk?: Desk;
  /** Who a layer that asks a model something of its input asks for (`render/models/answering.ts`): what the photo has of it already is found, and what it uses kept. */
  asker?: Asker;
  /**
   * The photo's own picture, under what crops and turns it, when that is
   * what the input shows, and where it lies on it (places 0–1 on it to
   * places 0–1 on the input). Null, or left out, when something under this
   * layer may show another scene (`render/scene.ts`).
   */
  scene?: LayerScene | null;
  /**
   * The same picture when what the input shows is its very pixels, cropped,
   * turned and retouched only: what a copying stroke reads where its source
   * lies past the input's edges. Null, or left out, otherwise.
   */
  uncropped?: LayerScene | null;
  /**
   * The same with color layers between too, which `through` draws: what a
   * layer that looks at a part of the photo (a gray card) reads where a
   * crop cut that part off. Null, or left out, when what is between them
   * has to see all of its picture.
   */
  beyond?: (LayerScene & { through: Coloring }) | null;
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
  /**
   * Another layer of this photo (as `layer` finds it) as a brush draws it:
   * its outlines when it is shapes and paths, else its picture cut to
   * where it draws. Null when the job carries no such layer, or it draws
   * nothing.
   */
  art: (id: string) => Promise<BrushArt | null>;
};

/** Gives a part of the photo's own pixels, drawn on `part`, the colors the layers over it do; `box`: where on the picture it lies. */
export type Coloring = (part: OffscreenCanvas, box: PixelBox) => Promise<void>;

/** The photo's own picture as a layer looks at it (`RenderContext.scene`). */
export type LayerScene = {
  map: Homography;
  /** Runs `use` on it, at the size the layer is drawn at; it stays open meanwhile. */
  own: <T>(use: (picture: ImageBitmap) => Promise<T>) => Promise<T>;
};

/**
 * The open photo a layer is drawn for, for one whose work goes on past one
 * drawing: a model's tiles that take minutes, the edges of the picture at
 * full size under a drag of its smaller copy (`render/models/desk.ts`).
 */
export type Desk = {
  /** Which photo: the same object for all its drawings. */
  photo: object;
  /** What the layer's result is made from: a failure is the same one while this is. */
  chain: string;
  /** What the picture under it is made from: the same one while this is. */
  under: string;
  /** How much smaller the photo's smaller copy is; 1 when it has none. */
  copyScale: number;
  /**
   * The drawing is for the screen, where a picture that isn't finished will
   * do: the layer draws what it has and calls this, and `again` once there
   * is more. Left out, the drawing waits for all of it.
   */
  unfinished?: () => void;
  /**
   * Draws the screen's picture again: there is more than was drawn. `box`:
   * only where that lies, in the picture at full size; without one, all
   * over the smaller copy, `all` once nothing more comes.
   */
  again: (box?: PixelBox, all?: boolean) => void;
  /** What the screen shows of this layer's picture (`whole` its size) in its own pixels; null when it shows it smaller. */
  seen: (whole: Size) => PixelBox | null;
  /** What is over it runs a model again for each picture under it: nothing unfinished is drawn for that. */
  heavyAbove: () => boolean;
  /** The picture under it at full size, when this drawing is a smaller copy's and that one is there. */
  original: () => Promise<ImageBitmap> | null;
};

export type Raster = ImageBitmap | OffscreenCanvas;

export type LayerRenderer<S extends PropSchema> = (
  input: ImageBitmap,
  props: PropsOf<S>,
  context: RenderContext,
) => Raster | Promise<Raster>;
