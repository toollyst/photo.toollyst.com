import { type Area, isAreaKept, normalizeArea } from '../core/area/area';
import { normalizePenSamples, type PenSample } from '../core/brush/pen-data';
import { CURVE_CHANNELS, normalizeCurve } from '../core/color/curve';
import { normalizeTable, type TableColor } from '../core/color/table';
import { type FlatField, normalizeFlatField } from '../core/flat-field';
import { type AnimationFrame, normalizeFrames } from '../core/frames';
import { sameData } from '../core/hash';
import {
  type InstanceOverride,
  normalizeInstanceOverrides,
} from '../core/instance-overrides';
import { type LensProfile, normalizeLensProfile } from '../core/lens-profile';
import {
  type FreeformPoint,
  normalizeFreeformPoints,
} from '../core/paint/freeform-gradient';
import {
  type ColorMesh,
  normalizeColorMesh,
} from '../core/paint/gradient-mesh';
import { type ColorStop, normalizeStops } from '../core/paint/paint-geometry';
import { normalizeAppearance, type StoredEntry } from '../core/path/appearance';
import {
  type LivePaintMark,
  normalizeLivePaints,
} from '../core/path/live-paint';
import { normalizeStroke } from '../core/path/stroke';
import { normalizeSymbols, type SymbolInstance } from '../core/path/symbols';
import { normalizeSymmetry } from '../core/path/symmetry';
import {
  normalizeWidthPoints,
  type WidthPoint,
} from '../core/path/variable-stroke';
import {
  normalizeEffects,
  type VectorEffect,
} from '../core/path/vector-effects';
import { normalizePath, type PathData } from '../core/path/vector-path';
import {
  anywhereRect,
  clamp,
  clampPlacement,
  clampRect,
  FULL_RECT,
} from '../core/place/geometry';
import { type FieldPin, normalizePins } from '../core/place/pins';
import { normalizeWarp } from '../core/place/placement';
import { normalizeRuns, type TextRun } from '../core/text/text-runs';
import { normalizeTracks, type TimelineTrack } from '../core/timeline';
import type {
  Artboard,
  Curve,
  Line,
  Lut,
  Placement,
  Rect,
  Stroke,
  WarpMesh,
} from '../core/types';
import { type Laid, normalizeLaid } from '../surface/laid';

/*
 * Every setting in the engine is described by a prop spec. The same spec
 * drives the value checks here, the controls in the full inspector and the
 * fields a tool exposes, so a setting is defined once.
 */

export type Option<V extends string | number = string | number> = {
  value: V;
  label: string;
  /** A heading the option is listed under, in a long list. */
  group?: string;
};

type Base<T> = {
  label: string;
  /** One sentence, shown as help next to the control. */
  hint?: string;
  default: T;
  /** What a new layer starts with, where that isn't `default`: what one made before the prop was there is read as. */
  fresh?: T;
  /** Hides the control unless this returns true for the sibling values. */
  visible?: (values: Record<string, unknown>) => boolean;
  /** Told by what makes the layer (where its mask's pixels are): never set by a hand or an agent, nor offered to one. */
  told?: true;
  /** Made for the photo it is on, of that photo alone (what a cutout keeps): another photo's settings leave each photo its own. */
  own?: true;
};

export type NumberProp = Base<number> & {
  type: 'number';
  /** The least and the most it is given (`givenValue`); `Infinity`: no most (`sliderMax` then ends the slider). */
  min: number;
  max: number;
  step?: number;
  unit?: string;
  /** Pairs the number input with a slider. */
  slider?: boolean;
  /**
   * Where the slider ends when the value goes further (`max`): a typed
   * value past it is kept, as Photoshop's fields take more than their
   * sliders show.
   */
  sliderMax?: number;
  /** Where the slider starts when the value goes further down (`min`). */
  sliderMin?: number;
  /**
   * A length in % of a side of the picture the layer draws on (the shorter,
   * the longer, or the width), so it keeps its pixels when the canvas
   * changes size around it (`reframe`). On a picture cropped small it is a
   * larger share than any it is given, and it is the same length again once
   * the crop goes: it is read as it is.
   */
  of?: 'short' | 'long' | 'width';
  /** A direction on the picture, in degrees: it turns as the picture does. */
  heading?: Heading | ((values: Record<string, unknown>) => Heading);
  /** A turn one way or the other (a twirl), or a side of a line: in a mirror it is the other. */
  handed?: true;
  /**
   * How far a copy is turned, clockwise, larger by the two props named (%,
   * below 0 mirrored): the picture turned under both what is copied and
   * where it lands, only a mirrored one turns further, a mirror turns it
   * the other way, and by quarters the two sizes trade places.
   */
  copies?: { across: string; down: string };
  /**
   * With the prop named, a place on the picture, in % of its width and of
   * its height: this is how far across, that how far down. It moves with
   * the picture under it.
   */
  across?: { down: string };
  /** With the prop named, a way over the picture, each a length `of` the same side, or, with no side, a share of what the layer draws: this across, that down. */
  shift?: { down: string };
};

/** How a direction on the picture is written as degrees. */
export type Heading = {
  /** Where 0 points. */
  zero: 'right' | 'up';
  /** Which way more goes. */
  way: 'clockwise' | 'counterclockwise';
  /**
   * Turned this far it is the same: a line without an arrow (180), a grid
   * (90). A whole turn, when not said.
   */
  same?: 90 | 180;
};

export type BooleanProp = Base<boolean> & { type: 'boolean' };

export type SelectProp<V extends string | number = string | number> =
  Base<V> & {
    type: 'select';
    options: readonly Option<V>[];
    /** Also accepts values outside the options, of the same type as the default. */
    custom?: boolean;
    /** Many options: picked from a list with a search, by their `group`. */
    search?: boolean;
    /** Options are fonts: each shows in its own typeface. */
    preview?: 'font';
    /**
     * Options that point a way over the picture: the one to the right, down,
     * to the left and up. They turn as the picture does.
     */
    compass?: readonly [
      right: V | null,
      down: V | null,
      left: V | null,
      up: V | null,
    ];
  };

export type ColorProp = Base<string> & {
  type: 'color';
  /** Also allows `transparent`; `part`: and one seen through in part, `#rrggbbaa`. */
  alpha?: boolean | 'part';
};

export type RectProp = Base<Rect> & {
  type: 'rect';
  /** Any size and place, past the image too, where a crop leaves it (`anywhereRect`); else kept inside it. */
  free?: 'anywhere';
  /**
   * Not a place on the picture the layer draws on, but on another photo, or
   * inside what the layer draws: what moves the picture leaves it.
   */
  elsewhere?: true;
};

/** Where an overlay sits and how it is turned. Dragged on the canvas. */
export type TransformProp = Base<Placement> & {
  type: 'transform';
  /**
   * Where the whole picture goes (a layer's transform, the whole frame when
   * untouched), not a box on it: when the canvas changes size around the
   * picture, it keeps mapping the same pixels.
   */
  frame?: boolean;
  /**
   * The prop (a free `rect`) naming the part of the picture that goes into
   * the box, as a smart object's own canvas: the whole picture when
   * untouched. A frame transform with one keeps both on their pixels when
   * the canvas changes size around them.
   */
  source?: string;
  /** What is in the box is read: a mirror puts it where its picture is, and leaves it readable. */
  reads?: true;
};

/** Two points dragged on the canvas, e.g. where a gradient starts and ends. */
export type LineProp = Base<Line> & { type: 'line' };

/** Brush strokes painted on the canvas, e.g. a mask. */
export type StrokesProp = Base<Stroke[]> & {
  type: 'strokes';
  /**
   * In 0–1 units of the layer's box (Puppet Warp's pins on a shape), not of
   * the whole picture: they stay when the canvas changes size around it,
   * and reach far past a thin box (`BOX_REACH`).
   */
  inBox?: boolean;
  /**
   * What its strokes carry besides where they go: a copying brush's source
   * (`from`, `fromTransform`), Liquify's way and strength (`mode`,
   * `strength`), what rubbing does and how strongly (`rub`, `strength`). What a prop does not hold, nothing sets.
   */
  holds?: readonly StrokeHolds[];
  /** The `photos` setting that says whose places its strokes copy from: while it names another photo, those stay as this one is cropped or turned. */
  copiesFrom?: string;
};

/** What a kind of stroke may carry besides its points, size and color. */
export type StrokeHolds = 'source' | 'warp' | 'rub';

/** How far past its box (in its units) a box's strokes reach: a thin box's pins go well beyond it. */
const BOX_REACH = [-50, 51] as const;

/** A vector path, drawn with the pen and edited point by point on the canvas. */
export type PathProp = Base<PathData> & {
  type: 'path';
  /**
   * In 0–1 units of the whole picture (a vector mask), not of a box: it
   * moves with the picture when the canvas changes size around it.
   */
  whole?: boolean;
  /** As far past the picture as it was drawn; else kept near its box. */
  free?: 'anywhere';
};

/** A tone curve for each channel, bent by dragging points. */
export type CurveProp = Base<Curve> & { type: 'curve' };

/** A color lookup table, loaded from a `.cube` file. */
export type LutProp = Base<Lut> & { type: 'lut' };

/**
 * The colors a gradient passes through between its start and end colors,
 * each at its place along it (`ColorStop`). None: two colors.
 */
export type StopsProp = Base<ColorStop[]> & {
  type: 'stops';
  /** The sibling props of the colors at its start and end, for a preview. */
  ends?: readonly [string, string];
  /** The sibling prop of how its colors are mixed (`Between`). */
  between?: string;
};

/**
 * Colors by themselves, each maybe drawn as another or clear (`TableColor`):
 * those kept in a table of few colors.
 */
export type ColorsProp = Base<TableColor[]> & {
  type: 'colors';
  /** At most so many. */
  most: number;
};

/**
 * Widths along a line, as Illustrator's Width tool sets them (`WidthPoint`):
 * at a place along it (%), a share of its width (%). None: one width.
 */
export type WidthsProp = Base<WidthPoint[]> & { type: 'widths' };

/**
 * More fills and strokes on an object, over or under its own (Illustrator's
 * Appearance, `core/path/appearance.ts`), the top one first. Lengths are % of
 * the picture's shorter side with `of`, else of the object's own unit (a
 * text's font size).
 */
export type AppearanceProp = Base<StoredEntry[]> & {
  type: 'appearance';
  of?: 'short';
};

/**
 * Live effects on a vector outline, in order (Illustrator's Effect menu,
 * `core/path/vector-effects.ts`): each changes the outline the one before made.
 * Lengths are % of the picture's shorter side.
 */
export type EffectsProp = Base<VectorEffect[]> & { type: 'effects' };

/** One of a list of things with settings of their own: which kind it is, and what is set of it. */
export type PropSet = {
  of: string;
  values: Record<string, unknown>;
  /** The swatches its colors follow, by their settings. */
  links?: Record<string, string>;
};

/**
 * Any number of things, each of one of these kinds with that kind's own
 * settings (a layer's second drop shadow), in order. What is not set of one
 * is its default.
 */
export type SetsProp = Base<PropSet[]> & {
  type: 'sets';
  of: Readonly<Record<string, { label: string; props: PropSchema }>>;
};

/**
 * A mesh over a box (`WarpMesh`: its points in 0–1 of the box), as an
 * envelope bends what is in it.
 */
export type MeshProp = Base<WarpMesh> & { type: 'mesh' };

/**
 * A gradient mesh (`ColorMesh`): points over a box (0–1 of it), each with
 * a color, the colors flowing smoothly between them.
 */
export type ColorMeshProp = Base<ColorMesh> & { type: 'colorMesh' };

/**
 * A freeform gradient's colors (Illustrator's), each at a place in the box
 * (0–1) reaching out as far as its spread (`FreeformPoint`).
 */
export type ColorPointsProp = Base<FreeformPoint[]> & {
  type: 'colorPoints';
  /**
   * At places of the whole picture (Colorize's focal points), not of a
   * box, their spread a share of its shorter side: they move with the
   * picture when the canvas changes size around it.
   */
  whole?: boolean;
};

/**
 * Colors kept at points (`LivePaintMark`, 0–1 of the box), as Live Paint
 * keeps them: each fills the face the point is in, or with `edges`
 * strokes the edge nearest it (with its width).
 */
export type PaintsProp = Base<LivePaintMark[]> & {
  type: 'paints';
  edges?: boolean;
  /** What a face's fill may be set to when it is more than a color (`LivePaintMark.fill`): a shape's fill props. */
  fills?: PropSchema;
};

/**
 * Places on the picture, each with an amount (`FieldPin`: 0–1 of the whole
 * picture, 0–100 %), as Field Blur's pins set its blur.
 */
export type PinsProp = Base<FieldPin[]> & { type: 'pins' };

/** What a pen said along a line drawn with it (`PenSample`): pressure, tilt, bearing, rotation. */
export type PenProp = Base<PenSample[]> & { type: 'pen' };

/**
 * What an instance draws differently from its original (`InstanceOverride`):
 * a part's id and the values it takes there.
 */
export type OverridesProp = Base<InstanceOverride[]> & { type: 'overrides' };

/** A symbol set's copies (`SymbolInstance`): each its place in the box, size, turn, see-through and tint. */
export type SymbolsProp = Base<SymbolInstance[]> & { type: 'symbols' };

/** An animation's frames (`AnimationFrame`): each its delay and changes. */
export type FramesProp = Base<AnimationFrame[]> & { type: 'frames' };

/** A video timeline's tracks (`TimelineTrack`): each layer's clip, fades and keyframes. */
export type TracksProp = Base<TimelineTrack[]> & { type: 'tracks' };

/** Styles on ranges of a text's letters (`TextRun`): its character and paragraph settings. */
export type RunsProp = Base<TextRun[]> & { type: 'runs' };

/** Other photos in the workspace, by id, in order. */
export type PhotosProp = Base<string[]> & {
  type: 'photos';
  max: number;
  /**
   * The photo being edited is slot 1 and these follow (collage, PDF). Off for
   * layers that only read other photos, like a placed logo.
   */
  selfFirst?: boolean;
  /** Left empty it means something of its own: no open photo is put in it for the person. */
  optional?: boolean;
};

/**
 * Pixels kept apart from the steps (an asset), by id: what merging or
 * rasterizing layers made. Set by the editor, never typed; '' is none.
 */
export type AssetProp = Base<string> & { type: 'asset' };

/**
 * An area (`Area`: shapes added, taken away and intersected), kept as the
 * shapes it is made of, drawn when used: a live mask. Null for none.
 */
export type AreaProp = Base<Area | null> & { type: 'area' };

/**
 * Points a model found on the picture (a face's outline, eyes and mouth), as
 * x, y pairs in 0–1 of the image, `count` points or none. Kept with the layer
 * so it draws the same on any device, with or without the model. Set by the
 * editor, never typed.
 */
export type LandmarksProp = Base<number[]> & {
  type: 'landmarks';
  count: number;
};

/**
 * Where a layer's art lies on something in the photo (a mockup): the face of
 * it, in 0–1 of the picture, and the art's place on that. Set by the mockup's
 * tool and `doc`'s `layOn`, never typed.
 */
export type LaidProp = Base<Laid | null> & { type: 'laid' };

/**
 * A measured lens at the focal length and aperture of the photo (a lens
 * profile, `LensProfile`), or none. Found from the photo's camera and lens
 * in lensfun's database by the editor, never typed.
 */
export type LensProp = Base<LensProfile | null> & { type: 'lens' };

/**
 * How uneven the lens and the sensor made the light (`FlatField`), or none:
 * measured by the editor on a photo of plain white paper, never typed.
 */
export type FlatProp = Base<FlatField | null> & { type: 'flat' };

/**
 * The pages of a design (`Artboard`): named rectangles in pixels of the
 * canvas, in order.
 */
export type ArtboardsProp = Base<Artboard[]> & {
  type: 'artboards';
  max: number;
};

/**
 * Boxes on the picture, in order (`Placement`, 0–1 of the image): the
 * frames threaded text runs on into.
 */
export type PlacementsProp = Base<Placement[]> & {
  type: 'placements';
  /** As many as given when left out. */
  max?: number;
};

/**
 * A layer text wraps around (Illustrator's Text Wrap): its kind and values
 * as it draws, and how far off (`offset`, % of the picture's shorter side)
 * or inside it (`invert`) the text keeps.
 */
export type WrapObject = {
  kind: string;
  props: Record<string, unknown>;
  offset: number;
  invert: boolean;
};

/**
 * The layers text wraps around: never set by hand, the document fills it
 * as the layers above the text are (`doc`'s jobs).
 */
export type WrapsProp = Base<WrapObject[]> & {
  type: 'wraps';
  max: number;
};

export type TextProp = Base<string> & {
  type: 'text';
  multiline?: boolean;
  /** The most letters it keeps (500 when left out); `Infinity`: no most. */
  maxLength?: number;
  placeholder?: string;
};

export type PropSpec =
  | NumberProp
  | BooleanProp
  | SelectProp
  | ColorProp
  | RectProp
  | TransformProp
  | LineProp
  | StrokesProp
  | PathProp
  | CurveProp
  | LutProp
  | StopsProp
  | WidthsProp
  | AppearanceProp
  | EffectsProp
  | SetsProp
  | MeshProp
  | ColorMeshProp
  | ColorPointsProp
  | PaintsProp
  | PinsProp
  | PenProp
  | OverridesProp
  | SymbolsProp
  | FramesProp
  | TracksProp
  | RunsProp
  | TextProp
  | PhotosProp
  | AssetProp
  | AreaProp
  | LandmarksProp
  | ColorsProp
  | LaidProp
  | LensProp
  | FlatProp
  | ArtboardsProp
  | PlacementsProp
  | WrapsProp;

export type PropSchema = Record<string, PropSpec>;

export type ValueOf<P extends PropSpec> = P extends NumberProp
  ? number
  : P extends BooleanProp
    ? boolean
    : P extends SelectProp<infer V>
      ? V
      : P extends ColorProp
        ? string
        : P extends RectProp
          ? Rect
          : P extends TransformProp
            ? Placement
            : P extends LineProp
              ? Line
              : P extends StrokesProp
                ? Stroke[]
                : P extends PathProp
                  ? PathData
                  : P extends CurveProp
                    ? Curve
                    : P extends LutProp
                      ? Lut
                      : P extends StopsProp
                        ? ColorStop[]
                        : P extends WidthsProp
                          ? WidthPoint[]
                          : P extends PinsProp
                            ? FieldPin[]
                            : P extends PenProp
                              ? PenSample[]
                              : P extends OverridesProp
                                ? InstanceOverride[]
                                : P extends SymbolsProp
                                  ? SymbolInstance[]
                                  : P extends FramesProp
                                    ? AnimationFrame[]
                                    : P extends TracksProp
                                      ? TimelineTrack[]
                                      : P extends AppearanceProp
                                        ? StoredEntry[]
                                        : P extends EffectsProp
                                          ? VectorEffect[]
                                          : P extends SetsProp
                                            ? PropSet[]
                                            : P extends MeshProp
                                              ? WarpMesh
                                              : P extends PaintsProp
                                                ? LivePaintMark[]
                                                : P extends RunsProp
                                                  ? TextRun[]
                                                  : P extends TextProp
                                                    ? string
                                                    : P extends PhotosProp
                                                      ? string[]
                                                      : P extends AssetProp
                                                        ? string
                                                        : P extends AreaProp
                                                          ? Area | null
                                                          : P extends LandmarksProp
                                                            ? number[]
                                                            : P extends LaidProp
                                                              ? Laid | null
                                                              : P extends LensProp
                                                                ? LensProfile | null
                                                                : P extends FlatProp
                                                                  ? FlatField | null
                                                                  : P extends ArtboardsProp
                                                                    ? Artboard[]
                                                                    : P extends PlacementsProp
                                                                      ? Placement[]
                                                                      : P extends WrapsProp
                                                                        ? WrapObject[]
                                                                        : P extends ColorsProp
                                                                          ? TableColor[]
                                                                          : never;

export type PropsOf<S extends PropSchema> = { [K in keyof S]: ValueOf<S[K]> };

export const prop = {
  number: (spec: Omit<NumberProp, 'type'>): NumberProp => ({
    type: 'number',
    ...spec,
  }),
  boolean: (spec: Omit<BooleanProp, 'type'>): BooleanProp => ({
    type: 'boolean',
    ...spec,
  }),
  select: <const V extends string | number>(
    spec: Omit<SelectProp<V>, 'type'>,
  ): SelectProp<V> => ({ type: 'select', ...spec }),
  color: (spec: Omit<ColorProp, 'type'>): ColorProp => ({
    type: 'color',
    ...spec,
  }),
  rect: (
    spec: Omit<RectProp, 'type'> = { label: 'Area', default: FULL_RECT },
  ) => ({ type: 'rect', ...spec }) satisfies RectProp,
  transform: (spec: Omit<TransformProp, 'type'>): TransformProp => ({
    type: 'transform',
    ...spec,
  }),
  line: (spec: Omit<LineProp, 'type'>): LineProp => ({ type: 'line', ...spec }),
  path: (spec: Omit<PathProp, 'type'>): PathProp => ({
    type: 'path',
    ...spec,
  }),
  strokes: (spec: Omit<StrokesProp, 'type'>): StrokesProp => ({
    type: 'strokes',
    ...spec,
  }),
  curve: (spec: Omit<CurveProp, 'type'>): CurveProp => ({
    type: 'curve',
    ...spec,
  }),
  lut: (spec: Omit<LutProp, 'type'>): LutProp => ({ type: 'lut', ...spec }),
  stops: (spec: Omit<StopsProp, 'type'>): StopsProp => ({
    type: 'stops',
    ...spec,
  }),
  colors: (spec: Omit<ColorsProp, 'type'>): ColorsProp => ({
    type: 'colors',
    ...spec,
  }),
  widths: (spec: Omit<WidthsProp, 'type'>): WidthsProp => ({
    type: 'widths',
    ...spec,
  }),
  appearance: (spec: Omit<AppearanceProp, 'type'>): AppearanceProp => ({
    type: 'appearance',
    ...spec,
  }),
  effects: (spec: Omit<EffectsProp, 'type'>): EffectsProp => ({
    type: 'effects',
    ...spec,
  }),
  sets: (spec: Omit<SetsProp, 'type'>): SetsProp => ({
    type: 'sets',
    ...spec,
  }),
  mesh: (spec: Omit<MeshProp, 'type'>): MeshProp => ({
    type: 'mesh',
    ...spec,
  }),
  colorMesh: (spec: Omit<ColorMeshProp, 'type'>): ColorMeshProp => ({
    type: 'colorMesh',
    ...spec,
  }),
  colorPoints: (spec: Omit<ColorPointsProp, 'type'>): ColorPointsProp => ({
    type: 'colorPoints',
    ...spec,
  }),
  paints: (spec: Omit<PaintsProp, 'type'>): PaintsProp => ({
    type: 'paints',
    ...spec,
  }),
  pen: (spec: Omit<PenProp, 'type'>): PenProp => ({
    type: 'pen',
    ...spec,
  }),
  overrides: (spec: Omit<OverridesProp, 'type'>): OverridesProp => ({
    type: 'overrides',
    ...spec,
  }),
  pins: (spec: Omit<PinsProp, 'type'>): PinsProp => ({
    type: 'pins',
    ...spec,
  }),
  symbols: (spec: Omit<SymbolsProp, 'type'>): SymbolsProp => ({
    type: 'symbols',
    ...spec,
  }),
  frames: (spec: Omit<FramesProp, 'type'>): FramesProp => ({
    type: 'frames',
    ...spec,
  }),
  tracks: (spec: Omit<TracksProp, 'type'>): TracksProp => ({
    type: 'tracks',
    ...spec,
  }),
  runs: (spec: Omit<RunsProp, 'type'>): RunsProp => ({
    type: 'runs',
    ...spec,
  }),
  text: (spec: Omit<TextProp, 'type'>): TextProp => ({ type: 'text', ...spec }),
  photos: (spec: Omit<PhotosProp, 'type'>): PhotosProp => ({
    type: 'photos',
    ...spec,
  }),
  asset: (spec: Omit<AssetProp, 'type'>): AssetProp => ({
    type: 'asset',
    ...spec,
  }),
  area: (spec: Omit<AreaProp, 'type'>): AreaProp => ({
    type: 'area',
    ...spec,
  }),
  landmarks: (spec: Omit<LandmarksProp, 'type'>): LandmarksProp => ({
    type: 'landmarks',
    ...spec,
  }),
  laid: (spec: Omit<LaidProp, 'type'>): LaidProp => ({ type: 'laid', ...spec }),
  lens: (spec: Omit<LensProp, 'type'>): LensProp => ({ type: 'lens', ...spec }),
  flat: (spec: Omit<FlatProp, 'type'>): FlatProp => ({ type: 'flat', ...spec }),
  artboards: (spec: Omit<ArtboardsProp, 'type'>): ArtboardsProp => ({
    type: 'artboards',
    ...spec,
  }),
  placements: (spec: Omit<PlacementsProp, 'type'>): PlacementsProp => ({
    type: 'placements',
    ...spec,
  }),
  wraps: (spec: Omit<WrapsProp, 'type'>): WrapsProp => ({
    type: 'wraps',
    ...spec,
  }),
};

const HEX = /^#[0-9a-f]{6}$/i;
const HEX_PART = /^#[0-9a-f]{8}$/i;
/** An asset's id: letters, digits and dashes, as ids are made. */
const ASSET_ID = /^[A-Za-z0-9-]{1,64}$/;

const isRect = (value: unknown): value is Rect =>
  typeof value === 'object' &&
  value !== null &&
  ['x', 'y', 'width', 'height'].every(
    (key) => typeof (value as Record<string, unknown>)[key] === 'number',
  );

const PLACEMENT_KEYS = ['x', 'y', 'width', 'height', 'rotation'] as const;

const isLine = (value: unknown): value is Line =>
  typeof value === 'object' &&
  value !== null &&
  ['x1', 'y1', 'x2', 'y2'].every((key) =>
    Number.isFinite((value as Record<string, unknown>)[key]),
  );

/** The largest artboard side and how far one may sit from the canvas, in pixels. */
export const MAX_ARTBOARD_SIDE = 16384;

function normalizeArtboard(value: unknown, index: number): Artboard | null {
  if (!isRect(value)) return null;
  const { x, y, width, height } = value;
  if (![x, y, width, height].every(Number.isFinite)) return null;
  const name = (value as { name?: unknown }).name;
  const side = (n: number) => clamp(Math.round(n), 1, MAX_ARTBOARD_SIDE);
  const place = (n: number) =>
    clamp(Math.round(n), -MAX_ARTBOARD_SIDE, MAX_ARTBOARD_SIDE);
  return {
    name:
      typeof name === 'string' && name.trim()
        ? name.trim()
        : `Artboard ${index + 1}`,
    x: place(x),
    y: place(y),
    width: side(width),
    height: side(height),
  };
}

/** A length as it is kept: any, on the side of 0 it can be on. */
const keptLength = (n: number, least: number) =>
  least < 0 ? n : n > 0 ? n : least;

/**
 * A value as a person or an agent gives it, or a file does: valid, and a
 * number within its least and most.
 */
export function givenValue(spec: PropSpec, value: unknown): unknown {
  if (spec.type === 'sets' && Array.isArray(value)) {
    return normalizeSets(spec, value, givenValue);
  }
  const kept = normalizeValue(spec, value);
  return spec.type === 'number'
    ? clamp(kept as number, spec.min, spec.max)
    : kept;
}

/** The things of a list that are of its kinds, each with the settings it says, made valid as `each` does. */
function normalizeSets(
  { of }: SetsProp,
  value: readonly unknown[],
  each: (spec: PropSpec, value: unknown) => unknown = normalizeValue,
): PropSet[] {
  return value.flatMap((item): PropSet[] => {
    if (typeof item !== 'object' || item === null) return [];
    const { of: kind, values, links } = item as Partial<PropSet>;
    const props = typeof kind === 'string' ? of[kind]?.props : undefined;
    if (!kind || !props || typeof values !== 'object' || !values) return [];
    return [
      {
        of: kind,
        values: Object.fromEntries(
          Object.entries(values).flatMap(([key, one]) =>
            props[key] ? [[key, each(props[key], one)]] : [],
          ),
        ),
        ...(typeof links === 'object' && links ? { links } : {}),
      },
    ];
  });
}

/**
 * Coerces a stored value into a valid one, falling back to the default.
 * Where it is and how large are never changed: a crop puts it past the
 * picture and makes it many times as large, and it is what it was once the
 * crop goes. What it may be when it is given is `givenValue`'s.
 */
export function normalizeValue(spec: PropSpec, value: unknown): unknown {
  switch (spec.type) {
    case 'number': {
      const n = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(n)) return spec.default;
      return spec.of ? keptLength(n, spec.min) : clamp(n, spec.min, spec.max);
    }
    case 'boolean':
      return typeof value === 'boolean' ? value : spec.default;
    case 'select':
      return spec.options.some((option) => option.value === value) ||
        (spec.custom && typeof value === typeof spec.default)
        ? value
        : spec.default;
    case 'color':
      return typeof value === 'string' &&
        (HEX.test(value) ||
          (spec.alpha && value === 'transparent') ||
          (spec.alpha === 'part' && HEX_PART.test(value)))
        ? value
        : spec.default;
    case 'rect':
      return isRect(value)
        ? spec.free
          ? anywhereRect(value)
          : clampRect(value)
        : spec.default;
    case 'transform':
      // Any size and anywhere (clampPlacement), so only a number that is one.
      return isRect(value) &&
        typeof (value as Placement).rotation === 'number' &&
        PLACEMENT_KEYS.every((key) =>
          Number.isFinite((value as Placement)[key]),
        )
        ? clampPlacement(value as Placement)
        : spec.default;
    case 'line': {
      if (!isLine(value)) return spec.default;
      // Where it is stays: a crop leaves its ends far past the picture, and
      // they are back where they were with it.
      const { x1, y1, x2, y2 } = value;
      return { x1, y1, x2, y2 };
    }
    case 'strokes':
      return Array.isArray(value)
        ? value
            .map((stroke) =>
              keptWithin(
                normalizeStroke(stroke, spec.inBox ? BOX_REACH : undefined),
                stroke,
              ),
            )
            .filter((stroke): stroke is Stroke => stroke !== null)
        : spec.default;
    case 'path':
      return normalizePath(value, spec.free) ?? spec.default;
    case 'curve': {
      const curve = (typeof value === 'object' && value) || {};
      return Object.fromEntries(
        CURVE_CHANNELS.map((channel) => [
          channel,
          normalizeCurve((curve as Record<string, unknown>)[channel]),
        ]),
      );
    }
    case 'lut': {
      const { name, asset } = ((typeof value === 'object' && value) ||
        {}) as Record<string, unknown>;
      return typeof asset === 'string' && asset && ASSET_ID.test(asset)
        ? { name: typeof name === 'string' ? name : '', asset }
        : spec.default;
    }
    case 'stops':
      return Array.isArray(value) ? normalizeStops(value) : spec.default;
    case 'colors':
      return Array.isArray(value)
        ? normalizeTable(value, spec.most)
        : spec.default;
    case 'widths':
      return Array.isArray(value) ? normalizeWidthPoints(value) : spec.default;
    case 'appearance':
      return Array.isArray(value) ? normalizeAppearance(value) : spec.default;
    case 'effects':
      return Array.isArray(value) ? normalizeEffects(value) : spec.default;
    case 'sets':
      return Array.isArray(value) ? normalizeSets(spec, value) : spec.default;
    case 'mesh':
      // A flat mesh changes nothing: the default (a flat one too).
      return normalizeWarp(value) ?? spec.default;
    case 'colorMesh':
      return normalizeColorMesh(value) ?? spec.default;
    case 'colorPoints':
      return normalizeFreeformPoints(value, spec.whole);
    case 'paints':
      return Array.isArray(value)
        ? normalizeLivePaints(
            value,
            !!spec.edges,
            spec.fills && ((fill) => keptFill(spec.fills as PropSchema, fill)),
          )
        : spec.default;
    case 'pins':
      return Array.isArray(value) ? normalizePins(value) : spec.default;
    case 'pen':
      return normalizePenSamples(value);
    case 'overrides':
      return normalizeInstanceOverrides(value);
    case 'symbols':
      return Array.isArray(value) ? normalizeSymbols(value) : spec.default;
    case 'frames':
      return Array.isArray(value) ? normalizeFrames(value) : spec.default;
    case 'tracks':
      return Array.isArray(value) ? normalizeTracks(value) : spec.default;
    case 'runs':
      return Array.isArray(value) ? normalizeRuns(value) : spec.default;
    case 'photos':
      return Array.isArray(value)
        ? value.filter((id) => typeof id === 'string').slice(0, spec.max)
        : spec.default;
    case 'text':
      return typeof value === 'string'
        ? value.slice(0, spec.maxLength ?? 500)
        : spec.default;
    case 'asset':
      return typeof value === 'string' && ASSET_ID.test(value)
        ? value
        : spec.default;
    case 'area':
      return normalizeArea(value) ?? spec.default;
    case 'landmarks':
      return Array.isArray(value) &&
        value.length === spec.count * 2 &&
        value.every((n) => Number.isFinite(n))
        ? value.map((n: number) => Math.round(n * 1e6) / 1e6)
        : spec.default;
    case 'laid':
      return normalizeLaid(value);
    case 'lens':
      return normalizeLensProfile(value);
    case 'flat':
      return normalizeFlatField(value);
    case 'artboards':
      return Array.isArray(value)
        ? value
            .slice(0, spec.max)
            .map(normalizeArtboard)
            .filter((board): board is Artboard => board !== null)
        : spec.default;
    case 'placements':
      return Array.isArray(value)
        ? value
            .filter(
              (each) =>
                isRect(each) &&
                typeof (each as Placement).rotation === 'number',
            )
            .slice(0, spec.max)
            .map((each) => clampPlacement(each as Placement))
        : spec.default;
    case 'wraps':
      return Array.isArray(value)
        ? value
            .filter(
              (each): each is WrapObject =>
                typeof each === 'object' &&
                each !== null &&
                typeof each.kind === 'string' &&
                typeof each.props === 'object' &&
                each.props !== null,
            )
            .slice(0, spec.max)
            .map((each) => ({
              kind: each.kind,
              props: each.props,
              offset: Number.isFinite(each.offset)
                ? clamp(each.offset, 0, 50)
                : 0,
              invert: each.invert === true,
            }))
        : spec.default;
  }
}

/** A face's fill made valid: what its kind uses, not the same as it starts; null for a plain color. */
export function keptFill(
  schema: PropSchema,
  given: Record<string, unknown>,
): Record<string, unknown> | null {
  const kept: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(schema)) {
    if (given[key] === undefined) continue;
    const value = normalizeValue(spec, given[key]);
    if (!sameData(value, spec.default)) kept[key] = value;
  }
  return kept.fillStyle && kept.fillStyle !== 'solid' ? kept : null;
}

/** Values as a file gives them, each within what it may be (`givenValue`); only those given. */
export const givenProps = (
  schema: PropSchema,
  values: Readonly<Record<string, unknown>>,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) =>
      schema[key] ? [[key, givenValue(schema[key], value)]] : [],
    ),
  );

/** What strokes are kept inside, each made valid once: many of them have the one that was selected then. */
const withins = new WeakMap<object, Area | null>();

/** A stroke made valid with what it was kept inside of, and painted across (`Stroke.within`, `symmetry`). */
function keptWithin(made: Stroke | null, given: unknown): Stroke | null {
  if (!made) return null;
  const { within, symmetry, onPaint } = given as {
    within?: unknown;
    symmetry?: unknown;
    onPaint?: unknown;
  };
  const across = symmetry ? normalizeSymmetry(symmetry) : null;
  const stroke =
    across || onPaint === true
      ? {
          ...made,
          ...(across ? { symmetry: across } : {}),
          ...(onPaint === true ? { onPaint } : {}),
        }
      : made;
  if (typeof within !== 'object' || !within) return stroke;
  let area = withins.get(within);
  if (area === undefined) {
    const made = normalizeArea(within);
    area = made && isAreaKept(made) ? made : null;
    withins.set(within, area);
    if (area) withins.set(area, area);
  }
  return area ? { ...stroke, within: area } : stroke;
}

export function normalizeProps<S extends PropSchema>(
  schema: S,
  values: Record<string, unknown>,
): PropsOf<S> {
  const props: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(schema)) {
    props[key] = normalizeValue(spec, values[key]);
  }
  return props as PropsOf<S>;
}

export const defaultsOf = <S extends PropSchema>(schema: S): PropsOf<S> =>
  normalizeProps(schema, {});
