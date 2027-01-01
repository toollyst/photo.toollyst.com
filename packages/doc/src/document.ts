import type {
  Area,
  Brush,
  CharacterStyle,
  ColorSettings,
  Guide,
  ParagraphStyle,
  PerspectiveGrid,
  Placement,
  Rect,
  Slant,
  SnapGrid,
  ToolRequest,
  Unit,
} from '@photo/engine';

import type { KeptPicture } from './area/area-kept';
import type { ScreenScale } from './files/export-settings';
import type { LiveBlend } from './layers/live-blend';
import type { CustomShape } from './vector/custom-shapes';
import type { ObjectsOnPath } from './vector/objects-on-path';

/**
 * What of a layer can be locked alone, as Photoshop's locks: where it is
 * (`place`), what is drawn on it (`content`: its words, shape, colors and
 * strokes), and what is clear on it (`clear`: paint goes only where
 * something is drawn already).
 */
export const HOLDS = ['place', 'content', 'clear'] as const;
export type Hold = (typeof HOLDS)[number];

/** One engine layer on a photo (`layer:<kind>`) and its values. */
export type Step = ToolRequest & {
  id: string;
  enabled: boolean;
  /**
   * The layer (board) it is drawn on, the innermost when that layer is in
   * another. A layer's steps, with those of the layers in it, are always
   * next to each other.
   */
  groupId?: string;
  /** Kept as it is, all of it: nothing it is set to changes, nor can it be picked on the canvas. */
  locked?: boolean;
  /** Locked in part (`locks.ts`). */
  holds?: readonly Hold[];
  /** Goes with the layers of the same: moved, scaled and turned together (`links.ts`). */
  tie?: string;
  /**
   * The photo's own Lens correction or Wide angle, put under its crops,
   * turns and sizes (`photo-side.ts`): it is worked out from the whole
   * picture the lens drew, whenever it was turned on. Only a step that went
   * in so has it: one of a document made before stays among the layers,
   * where its picture was made.
   */
  photoSide?: true;
  /**
   * It works on its layer as that one shows (`onShown` of a job): a hand's
   * strokes on a picture its layer moves or bends as one, kept at the places
   * of the photo they were painted at. They come last on the layer.
   */
  onShown?: true;
  /**
   * What a crop was last set to by hand, while the photo under it leans
   * another way than it did then: its frame at any tilt is worked out from
   * this (`crop-frame.ts`), never from the last one.
   */
  frame?: SetFrame;
  /**
   * Its color values that follow a global swatch, by value name: changing
   * the swatch changes them (those still its color).
   */
  links?: Record<string, string>;
  /** The graphic style it follows (Illustrator's): redefined, its look changes too. */
  graphicStyle?: string;
  /** What a person called it, where it has no layer of its own to hold a name (`nameLayer`). */
  name?: string;
  /** The color its row in the layers' list is marked with. */
  mark?: LayerMark;
  /** Its inks are laid over what is under it, which isn't left out there (Illustrator's Overprint). */
  overprint?: true;
  /** A History brush's layer: which picture of the photo it holds, so more strokes of the same go on it (`history-brush.ts`). */
  paintsBack?: string;
};

/**
 * What something came from in the shared library (`shared-library.ts`,
 * `elements.ts`): the item, and what it was then, so a photo can tell when
 * the library's is made anew.
 */
export type FromLibrary = {
  id: string;
  was: string;
  /** What the library's was made anew when it was left as it is: not asked again. */
  left?: string;
  /** How large a layer was laid. */
  by?: number;
  /** A layer that moves as one picture: something on it has no box to go by (a brush's strokes). */
  picture?: true;
};

/** The colors a layer's row can be marked with, Photoshop's own. */
export const LAYER_MARKS = [
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'violet',
  'gray',
] as const;
export type LayerMark = (typeof LAYER_MARKS)[number];

/** A crop's frame as it was set: 0–1 of the photo straightened by `angle`, its corners as `edges` says. */
export type SetFrame = { area: Rect; angle: number; edges: string };

/**
 * A layer, as in Photoshop: steps drawn together on a board of their own.
 * Shown as one row that expands.
 */
export type StepGroup = {
  id: string;
  name: string;
  /** Off bypasses every step in the group. */
  enabled: boolean;
  /**
   * A layer, as in Photoshop: a board its other steps draw on, apart from the
   * photo. Its first step is a `layer:board` step holding the board's
   * opacity, blend mode and mask.
   */
  board?: boolean;
  /**
   * A layer of tools (an adjustment layer): its board starts as the picture
   * below rather than see-through, so its tools change everything under it.
   */
  adjusts?: boolean;
  /**
   * The board this board is on (a layer in a layer, as Photoshop's groups
   * in groups): its steps sit among that board's, after its own step, and
   * it draws onto that board's buffer. None at the top of the stack.
   */
  parent?: string;
  /** Everything in it is locked. */
  locked?: boolean;
  /** Locked in part, all that is in it (`locks.ts`). */
  holds?: readonly Hold[];
  /** Goes with the layers of the same (`links.ts`). */
  tie?: string;
  /**
   * Pass through (Photoshop's for a group): what is on it mixes with what is
   * under it as if it were not on a layer, blend modes and adjustments
   * reaching through; then the layer's opacity and mask mix the result
   * with what was under it. An adjustment layer works this way too.
   */
  passThrough?: boolean;
  /** The color its row in the layers' list is marked with. */
  mark?: LayerMark;
  /** What is in it isn't listed until it is unfolded: how the list was left, no edit. */
  folded?: true;
  /** The library's layer it was made of. */
  from?: FromLibrary;
};

export type Selection =
  | { kind: 'source' }
  | { kind: 'output' }
  | { kind: 'step'; stepId: string }
  | { kind: 'group'; groupId: string };

/**
 * What is done to one photo: its steps in order, the groups they are in and
 * what is selected. Everything here reads and edits this; pixels, files and
 * results live elsewhere.
 */
export type PhotoDocument = {
  steps: Step[];
  groups: Record<string, StepGroup>;
  selection: Selection;
  /**
   * The area selected on the picture (marquee, lasso, subject …), as the
   * marching ants show it: not part of the output, but undone and redone
   * with the rest. None when nothing is selected.
   */
  area?: Area;
  /**
   * Selections saved by name (Photoshop's alpha channels): kept with the
   * document and loaded back as the selection. Not part of the output.
   */
  channels?: SavedChannel[];
  /** What those came to where the picture tells them, so nothing is found again (`area-kept.ts`). */
  drawn?: KeptPicture[];
  /** Swatches and named text styles the layers can follow. */
  library?: DocumentLibrary;
  /** Guides, the grid, units and resolution: how the canvas is measured. */
  layout?: DocumentLayout;
  /** Layer comps: how the layers were, by name, to bring back. */
  comps?: LayerComp[];
  /** Variables on layers and the data sets that fill them (Photoshop's). */
  variables?: DocumentVariables;
};

/**
 * What a variable changes on its layer: whether it shows (any layer), its
 * words (a text layer) or its picture (an image layer: one of the open
 * photos).
 */
export type VariableKind = 'visibility' | 'text' | 'picture';

/** A variable (Photoshop's Image › Variables): a named value of one layer. */
export type DocumentVariable = {
  id: string;
  name: string;
  kind: VariableKind;
  /** The step or layer (group) id it changes; empty for a sheet's column that goes to none. */
  layer: string;
};

/**
 * A data set: a value for each variable, by variable id: shown or not for
 * visibility (or a sheet's word for it, as it is written), words for text,
 * a photo (its id or name) for a picture. Variables it has no value for stay as they are.
 */
export type DataSet = {
  id: string;
  name: string;
  values: Record<string, string | boolean>;
};

/** A document's variables and data sets: kept beside its layers, never drawn. */
export type DocumentVariables = {
  list?: DocumentVariable[];
  sets?: DataSet[];
  /** The variable whose words the sets are called by. */
  named?: string;
};

/**
 * A layer comp (Photoshop's): how the layers were at one time, by name.
 * It keeps which were shown, where they were and how they looked; it
 * brings back those of them it `uses`. Layers made since are left alone.
 */
export type LayerComp = {
  id: string;
  name: string;
  comment?: string;
  uses: { visibility: boolean; position: boolean; appearance: boolean };
  /** Shown or not, by step and layer (group) id. */
  visibility: Record<string, boolean>;
  /** Each step's box (`placement`, a layer's own too), by step id. */
  position: Record<string, Placement>;
  /** Each step's look, by step id: the settings that are not its layer's own (`whole`), or its opacity, blend and layer style alone. */
  appearance: Record<string, Record<string, unknown>>;
  /** It keeps all of how a layer looks, its colors and settings too: those left out were as the layer starts. One from before didn't. */
  whole?: true;
  /** What the layers were called, by step and layer (group) id: to say which is gone. */
  names?: Record<string, string>;
};

/** A guide across the canvas, in its pixels. */
export type PlacedGuide = Guide & { id: string };

/** A guide on a slant, in the canvas's pixels; one that is level or upright is a `PlacedGuide`. */
export type PlacedSlant = Slant & { id: string };

/**
 * How a document is measured and laid out (Photoshop's guides, grid,
 * rulers' units and Image Size resolution): not part of the pixels, kept
 * with the document. The resolution goes in exported files.
 */
export type DocumentLayout = {
  guides?: PlacedGuide[];
  /** The guides on a slant. */
  slants?: PlacedSlant[];
  /** The grid, shown (and snapped to) when `visible`. */
  grid?: SnapGrid & { visible: boolean };
  /** Snapping to guides, objects and the grid; on unless false. */
  snap?: boolean;
  /** The units the rulers and the agent measure in; pixels when none. */
  units?: Unit;
  /** Pixels an inch, for print sizes and exported files. */
  ppi?: number;
  /**
   * Bleed: how far the canvas goes past where the print is cut, in its
   * pixels each side (InDesign's and Photoshop's bleed, held in the canvas):
   * a PDF/X's trim box is that far in.
   */
  bleed?: number;
  /**
   * Illustrator's perspective grid, in the canvas's pixels: what layers are
   * put on in perspective (`attachToPlane`), shown when `visible`.
   */
  perspective?: PerspectiveGrid & { visible: boolean };
  /**
   * The ground of the picture, for how large what is put on it is for real
   * (`ground.ts`): where its horizon is, in the canvas's pixels from the
   * top, and how high over the ground the camera was, in meters.
   */
  ground?: { horizon: number; camera: number };
  /**
   * Color management: the press the picture is separated and proofed for,
   * the rendering intent and black point compensation, and how the proof
   * shows it (Photoshop's Color Settings, Proof Setup and Proof Colors).
   */
  color?: ColorSettings;
  /** The rulers' zero, in the canvas's pixels; its top left when none. Places said in numbers count from it. */
  zero?: { x: number; y: number };
  /** The Count tool's marks, by group. */
  counts?: CountGroup[];
  /** Places whose color is read while values change (Photoshop's Color Sampler). */
  samples?: ColorSamples;
  /** What a length in the picture is for real (Photoshop's measurement scale): what is measured is said in it. */
  scale?: MeasureScale;
  /** What was measured and kept, the first first (Photoshop's Measurement Log). */
  records?: MeasureRecord[];
  /** Parts saved as files of their own: Photoshop's slices, Illustrator's assets. */
  slices?: Slice[];
  /** The sizes and formats the slices save at (Illustrator's Asset Export settings); once, as PNG, when none. */
  sliceScales?: SliceScale[];
  /** Where the light of layer effects using it comes from (Photoshop's Global Light); 120° at 30° when none. */
  light?: { angle: number; altitude: number };
  /** Illustrator's live blends: the steps between two ends, made again when either changes. */
  blends?: LiveBlend[];
  /** Illustrator's Objects on Path: things kept spread along a path. */
  onPath?: ObjectsOnPath[];
  /** The shape or path the photo's files are cut out by where a layout program places them (Photoshop's Clipping Path). */
  clippingPath?: string;
  /** Views kept by name (Illustrator's New View), to look at the same part again. */
  views?: SavedView[];
};

/** How the canvas is looked at: what is in the middle, in its pixels, how close, and turned or mirrored. */
export type SavedView = {
  id: string;
  name: string;
  /** The screen's pixels for one of the canvas's. */
  zoom: number;
  x: number;
  y: number;
  /** Clockwise, in degrees. */
  turn?: number;
  flipped?: true;
};

/** Places pinned in the canvas's pixels, and how large a square of them each color is the mean of. */
export type ColorSamples = {
  points: { id: string; x: number; y: number }[];
  size: number;
};

/**
 * A part of the picture saved as a file of its own: a box (Photoshop's
 * user slice), or what a layer draws, from the finished picture
 * (Photoshop's layer-based slice) or the layer alone on clear
 * (Illustrator's asset).
 */
export type Slice = {
  id: string;
  name: string;
  /** Its box in the canvas's pixels, when it is not a layer's. */
  box?: { x: number; y: number; width: number; height: number };
  /** The layer (a step or group id) whose drawing it is: its box follows it. */
  of?: string;
  /** With `of`, only that layer on clear rather than the finished picture there. */
  alone?: boolean;
  /**
   * With `alone`, its file is just this large at 1x whatever the layer's
   * size: the layer in the middle, room round it clear, made smaller where
   * it is larger (an icon on 24 × 24).
   */
  room?: { width: number; height: number };
  /** Its own sizes, rather than those of all (`sliceScales`). */
  scales?: SliceScale[];
};

/** One size a slice saves at; `svg` as vectors, where its layer is some, once. */
export type SliceScale = Omit<ScreenScale, 'format'> & {
  format: ScreenScale['format'] | 'svg';
};

/** So many pixels of the picture are so long, in a unit of any name ("µm", "km"). */
export type MeasureScale = { pixels: number; length: number; unit: string };

/** One line of what was measured: the numbers as they were then, in `unit` (areas in it squared). */
export type MeasureRecord = {
  id: string;
  name: string;
  of: 'line' | 'area' | 'part' | 'count';
  unit: string;
  values: Partial<Record<MeasureKey, number>>;
};

/** What a record can say, in the order it is read. */
export type MeasureKey =
  | 'count'
  | 'length'
  | 'dx'
  | 'dy'
  | 'angle'
  | 'area'
  | 'perimeter'
  | 'circularity'
  | 'x'
  | 'y'
  | 'width'
  | 'height'
  | 'gray'
  | 'grayMin'
  | 'grayMax'
  | 'grayMedian'
  | 'density';

/**
 * A group of the Count tool's marks (Photoshop's Count Group): numbered in
 * order, over the picture and never drawn in it.
 */
export type CountGroup = {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  /** The mark's size and the numbers', in screen pixels. */
  marker: number;
  label: number;
  /** Each count's place, in the canvas's pixels. */
  points: { x: number; y: number }[];
};

/** An ink of its own: what a swatch is printed with. Swatches of one name are one ink, each at its tint. */
export type SwatchInk = {
  /** What the press knows it by. */
  name: string;
  /** What it looks like laid on whole, `#rrggbb`. */
  solid: string;
  /** How much of it, 1–100 %. */
  tint: number;
  /** What stands for it where it can't be printed: %, each of four; worked out from `solid` when left out. */
  cmyk?: [number, number, number, number];
};

/** A color by name (Illustrator's swatches); a global one, changed, changes what follows it. */
export type Swatch = {
  id: string;
  name: string;
  color: string;
  global: boolean;
  /** Printed with an ink of its own (a spot color), on a plate of its own. */
  ink?: SwatchInk;
  /** The color group it is in (Illustrator's color groups), by name. */
  group?: string;
  /** The library's it is a copy of. */
  from?: FromLibrary;
};

/** Settings by name (Photoshop's character and paragraph styles). */
export type NamedStyle<T> = {
  id: string;
  name: string;
  style: T;
  /** The library's it is a copy of. */
  from?: FromLibrary;
};

/** What a document keeps by name for its layers to follow. */
export type DocumentLibrary = {
  swatches?: Swatch[];
  characterStyles?: NamedStyle<CharacterStyle>[];
  paragraphStyles?: NamedStyle<ParagraphStyle>[];
  /** Looks by name (Illustrator's graphic styles), by setting name. */
  graphicStyles?: NamedStyle<Record<string, unknown>>[];
  /** Font files the photo holds (`font-files.ts`), by their asset's id. */
  fonts?: FontFile[];
  /** Brush presets (`brushes.ts`): a brush's settings by name, a sampled tip among them. */
  brushes?: NamedStyle<Brush>[];
  /** Custom shapes (`custom-shapes.ts`): an outline by name, to draw again. */
  shapes?: NamedStyle<CustomShape>[];
};

/** A font file the photo holds: its asset's id, and what the file says it is. */
export type FontFile = {
  id: string;
  name: string;
  family: string;
  style: string;
};

/** A selection saved by name. */
export type SavedChannel = { id: string; name: string; area: Area };
