/*
 * A Photoshop file (PSD) as the ag-psd library reads and writes it, the
 * part of it the import and the export use. The library itself is loaded
 * by the window (from the CDN); these types are its shapes, so a pure edit
 * can take what it read and tests can build one in code.
 */

/** Pixels as RGBA bytes: 8 bits a channel, or 16 or 32 in deep files. */
export type PsdPixels = {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array | Uint16Array | Float32Array;
};

/** A layer mask: gray pixels in their box, `defaultColor` (0 or 255) outside it. */
export type PsdMask = {
  top?: number;
  left?: number;
  bottom?: number;
  right?: number;
  defaultColor?: number;
  disabled?: boolean;
  imageData?: PsdPixels;
};

/** A vector mask's point: [in x, in y, x, y, out x, out y], in pixels of the file. */
export type PsdKnot = { points: number[]; linked?: boolean };

export type PsdPath = {
  open: boolean;
  operation?: 'exclude' | 'combine' | 'subtract' | 'intersect';
  knots: PsdKnot[];
  fillRule?: 'even-odd' | 'non-zero';
};

export type PsdVectorMask = {
  invert?: boolean;
  disable?: boolean;
  paths: PsdPath[];
};

/** A color as Photoshop keeps one: 0–255 RGB, 0–1 RGB, or others. */
export type PsdColor =
  | { r: number; g: number; b: number }
  | { fr: number; fg: number; fb: number }
  | Record<string, number>;

export type PsdTextStyle = {
  font?: { name: string };
  fontSize?: number;
  fauxBold?: boolean;
  fauxItalic?: boolean;
  autoLeading?: boolean;
  leading?: number;
  tracking?: number;
  horizontalScale?: number;
  verticalScale?: number;
  fillColor?: PsdColor;
  strokeFlag?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
};

export type PsdText = {
  text: string;
  /** [xx, xy, yx, yy, tx, ty]: the text's own space onto the file. */
  transform?: number[];
  orientation?: 'horizontal' | 'vertical';
  warp?: { style?: string };
  style?: PsdTextStyle;
  styleRuns?: { length: number; style: PsdTextStyle }[];
  paragraphStyle?: { justification?: string; autoLeading?: number };
  shapeType?: 'point' | 'box';
  /** A box text's box, [left, top, right, bottom] in the text's own space. */
  boxBounds?: number[];
  textPath?: unknown;
};

export type PsdLayer = {
  name?: string;
  top?: number;
  left?: number;
  bottom?: number;
  right?: number;
  blendMode?: string;
  /** 0–1. */
  opacity?: number;
  /** 0–1: the layer's pixels without its styles. */
  fillOpacity?: number;
  hidden?: boolean;
  /** Clipped to the layer under it (the base of its clipping group). */
  clipping?: boolean;
  /** A group (a folder of layers), bottom first. */
  children?: PsdLayer[];
  imageData?: PsdPixels;
  mask?: PsdMask;
  vectorMask?: PsdVectorMask;
  text?: PsdText;
  adjustment?: unknown;
  effects?: unknown;
  placedLayer?: unknown;
};

export type PsdFile = {
  width: number;
  height: number;
  /** Layers bottom first; none in a flattened file. */
  children?: PsdLayer[];
  /** Every layer drawn together. */
  imageData?: PsdPixels;
};

/** The engine's blend modes (canvas composite operations) by Photoshop's name. */
const FROM_PSD: Record<string, string> = {
  normal: 'source-over',
  'pass through': 'source-over',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  darken: 'darken',
  lighten: 'lighten',
  'color dodge': 'color-dodge',
  'color burn': 'color-burn',
  'hard light': 'hard-light',
  'soft light': 'soft-light',
  difference: 'difference',
  exclusion: 'exclusion',
  hue: 'hue',
  saturation: 'saturation',
  color: 'color',
  luminosity: 'luminosity',
};

/** A Photoshop blend mode as the engine's; null for one it doesn't have. */
export const blendFromPsd = (mode: string | undefined): string | null =>
  mode === undefined ? 'source-over' : (FROM_PSD[mode] ?? null);

/** The engine's blend mode as Photoshop's (each has one). */
export function blendToPsd(blend: unknown): string {
  for (const [psd, engine] of Object.entries(FROM_PSD)) {
    if (engine === blend && psd !== 'pass through') return psd;
  }
  return 'normal';
}
