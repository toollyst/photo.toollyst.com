import {
  type BlendMode,
  CMYK_DEFAULT,
  cmykToLab,
  hexOfRgb,
  isCanvasBlend,
  rgbOfHsb,
  rgbOfLab,
} from '@photo/engine';

import type { LayerMark } from '../document';
import type { PsdPatternOverlay, PsdPatternUse } from './psd-pattern';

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
  /** Whether their colors are in the working space already (`psdInOwnColors`), not in the file's profile. */
  done?: boolean;
};

/** A layer mask: gray pixels in their box, `defaultColor` (0 or 255) outside it. */
export type PsdMask = {
  top?: number;
  left?: number;
  bottom?: number;
  right?: number;
  defaultColor?: number;
  disabled?: boolean;
  /** Drawn by Photoshop from the vector mask, not painted. */
  fromVectorData?: boolean;
  /** How much each of the layer's masks hides (0–1), and its soft edge, pixels. */
  userMaskDensity?: number;
  userMaskFeather?: number;
  vectorMaskDensity?: number;
  vectorMaskFeather?: number;
  imageData?: PsdPixels;
};

/** A vector mask's point: [in x, in y, x, y, out x, out y], in pixels of the file. */
type PsdKnot = { points: number[]; linked?: boolean };

type PsdPath = {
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

/** A color as ag-psd gives one: RGB 0–255 or 0–1, HSB 0–1, Lab (l 0–1, a and b −1–1), CMYK or gray 0–255. */
export type PsdColor =
  | { r: number; g: number; b: number }
  | { fr: number; fg: number; fb: number }
  | Record<string, number>;

/**
 * A Photoshop color as sRGB `#rrggbb` (black when there is none), whatever
 * it was picked in: RGB, HSB, Lab, gray, or CMYK (as our own coated paper
 * shows it). Colors in the file's own profile are made sRGB before this, by
 * the window (`psdColors`).
 */
export function colorFromPsd(color: PsdColor | undefined): string {
  const [r, g, b] = color ? rgbFromPsd(color) : [0, 0, 0];
  return hexOfRgb([r, g, b]);
}

/** As `colorFromPsd`, in numbers 0–255. */
function rgbFromPsd(color: PsdColor): number[] {
  const c = color as Record<string, number>;
  if ('r' in c) return [c.r, c.g, c.b];
  if ('fr' in c) return [c.fr * 255, c.fg * 255, c.fb * 255];
  if ('h' in c) return rgbOfHsb(c.h * 360, c.s * 100, c.b * 100);
  if ('l' in c) {
    // ag-psd's −1–1: a hundred and twenty-seven above, 128 below.
    const back = (n: number) => n * (n < 0 ? 128 : 127);
    return rgbOfLab(c.l * 100, back(c.a), back(c.b));
  }
  if ('c' in c) {
    const inks = [c.c, c.m, c.y, c.k].map((ink) => ink / 255);
    const [l, a, b] = cmykToLab(CMYK_DEFAULT, inks);
    return rgbOfLab(l, a, b);
  }
  // Gray counts ink in the file's color blocks: 0 is paper.
  if ('k' in c) return Array(3).fill(255 - c.k);
  return [0, 0, 0];
}

/** `#rrggbb` as a Photoshop color. */
export function colorToPsd(color: string): { r: number; g: number; b: number } {
  const n = Number.parseInt(color.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** A length in a Photoshop file: pixels, or other units (taken as pixels). */
export type PsdUnits = { units: string; value: number };

/** A contour (Photoshop's curve an effect's fade goes through): its name, and points 0–255. */
export type PsdContour = { name: string; curve: { x: number; y: number }[] };

/** What every layer effect has: whether it is on, and in the dialog. */
export type PsdEffect = {
  present?: boolean;
  showInDialog?: boolean;
  enabled?: boolean;
  blendMode?: string;
  color?: PsdColor;
  /** 0–1. */
  opacity?: number;
};

export type PsdShadow = PsdEffect & {
  size?: PsdUnits;
  /** Degrees the light comes from. */
  angle?: number;
  distance?: PsdUnits;
  /** The spread (choke), its value a percent though kept as pixels. */
  choke?: PsdUnits;
  useGlobalLight?: boolean;
  contour?: PsdContour;
  /** A drop shadow's Layer Knocks Out Drop Shadow. */
  layerConceals?: boolean;
  /** 0–1. */
  noise?: number;
};

export type PsdGlow = PsdEffect & {
  size?: PsdUnits;
  choke?: PsdUnits;
  /** An inner glow's: from the edges or the center. */
  source?: 'edge' | 'center';
  contour?: PsdContour;
  /** 0–1. */
  noise?: number;
  technique?: 'softer' | 'precise';
  /** 0–1. */
  range?: number;
  /** 0–1. */
  jitter?: number;
};

type PsdStroke = PsdEffect & {
  size?: PsdUnits;
  position?: 'inside' | 'center' | 'outside';
  fillType?: 'color' | 'gradient' | 'pattern';
  /** A gradient stroke's, with how it runs. */
  gradient?: PsdGradient & {
    style?: string;
    angle?: number;
    scale?: number;
    offset?: { x: number; y: number };
    reverse?: boolean;
    align?: boolean;
    interpolationMethod?: PsdInterpolation;
  };
  pattern?: PsdPatternUse;
};

export type PsdBevel = PsdEffect & {
  size?: PsdUnits;
  soften?: PsdUnits;
  angle?: number;
  altitude?: number;
  /** Depth, %. */
  strength?: number;
  style?: string;
  technique?: string;
  direction?: 'up' | 'down';
  highlightBlendMode?: string;
  shadowBlendMode?: string;
  highlightColor?: PsdColor;
  shadowColor?: PsdColor;
  highlightOpacity?: number;
  shadowOpacity?: number;
  useGlobalLight?: boolean;
  /** Its gloss contour. */
  contour?: PsdContour;
};

export type PsdSatin = PsdEffect & {
  size?: PsdUnits;
  distance?: PsdUnits;
  angle?: number;
  invert?: boolean;
  contour?: PsdContour;
};

/** A gradient: its color and opacity stops (locations and midpoints 0–1), or noise (ranges 0–1). */
export type PsdGradient = {
  name?: string;
  type: 'solid' | 'noise';
  /** 0–1: how softly it leaves and reaches each color. */
  smoothness?: number;
  colorStops?: { color: PsdColor; location: number; midpoint: number }[];
  opacityStops?: { opacity: number; location: number; midpoint: number }[];
  roughness?: number;
  colorModel?: string;
  randomSeed?: number;
  restrictColors?: boolean;
  addTransparency?: boolean;
  min?: number[];
  max?: number[];
};

/** How a file's gradient goes from color to color; `classic` (by their numbers) when it doesn't say. Photoshop's perceptual is Oklab's, as our `even`. */
export type PsdInterpolation = 'classic' | 'perceptual' | 'linear' | 'smooth';

/** What a shape or fill layer is filled with. */
export type PsdVectorContent =
  | { type: 'color'; color: PsdColor }
  | (PsdGradient & {
      style?: string;
      angle?: number;
      scale?: number;
      offset?: { x: number; y: number };
      reverse?: boolean;
      /** False: laid over the whole picture, not over what it fills. */
      align?: boolean;
      interpolationMethod?: PsdInterpolation;
    })
  | ({ type: 'pattern' } & PsdPatternUse);

export type PsdGradientOverlay = Omit<PsdEffect, 'color'> & {
  type?: string;
  angle?: number;
  scale?: number;
  offset?: { x: number; y: number };
  reverse?: boolean;
  align?: boolean;
  interpolationMethod?: PsdInterpolation;
  gradient?: PsdGradient;
};

/** A layer's style (Photoshop's layer effects). */
export type PsdEffects = {
  disabled?: boolean;
  /** Scales every effect's lengths, 1 being as they are. */
  scale?: number;
  dropShadow?: PsdShadow[];
  innerShadow?: PsdShadow[];
  outerGlow?: PsdGlow;
  innerGlow?: PsdGlow;
  stroke?: PsdStroke[];
  solidFill?: PsdEffect[];
  bevel?: PsdBevel;
  satin?: PsdSatin;
  gradientOverlay?: PsdGradientOverlay[];
  patternOverlay?: PsdPatternOverlay;
};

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
  /** Warp Text: its style (camelCase), bend and distortions in %, and axis. */
  warp?: {
    style?: string;
    value?: number;
    perspective?: number;
    perspectiveOther?: number;
    rotate?: 'horizontal' | 'vertical';
  };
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
  /** Its layer id ("lyid"), unique in the file. */
  id?: number;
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
  /** Whether a group is listed with its layers. */
  opened?: boolean;
  /** The color it is marked with in the Layers panel ('none' for none). */
  layerColor?: 'none' | LayerMark;
  imageData?: PsdPixels;
  /** Its pixel mask; with a vector mask beside it, both as one picture. */
  mask?: PsdMask;
  /** The pixel mask alone, where `mask` is both. */
  realMask?: PsdMask;
  /** An artboard (a group at the top): its page, and what is behind its layers. */
  artboard?: {
    rect: { top: number; left: number; bottom: number; right: number };
    color?: PsdColor;
    /** 1 white, 2 black, 3 nothing, 4 its color. */
    backgroundType?: number;
  };
  vectorMask?: PsdVectorMask;
  text?: PsdText;
  adjustment?: unknown;
  /** A shape or fill layer's fill: a color, a gradient (`PsdGradient` and how it runs) or a pattern. */
  vectorFill?: PsdVectorContent;
  /** A shape layer's outline, and whether its fill shows. */
  vectorStroke?: {
    strokeEnabled?: boolean;
    fillEnabled?: boolean;
    lineWidth?: PsdUnits;
    miterLimit?: number;
    lineCapType?: string;
    lineJoinType?: string;
    lineAlignment?: string;
    lineDashSet?: PsdUnits[];
    blendMode?: string;
    /** 0–1. */
    opacity?: number;
    content?: PsdVectorContent;
    /** Pixels per inch its points are at. */
    resolution?: number;
  };
  effects?: PsdEffects;
  /** Blend If: each range black low, black high, white low, white high. */
  blendingRanges?: PsdBlendingRanges;
  /** Knockout (the file says only whether, as Shallow). */
  /** Where what is linked with the layer starts (a pattern), in pixels of the file. */
  referencePoint?: { x: number; y: number };
  knockout?: boolean;
  /** A smart object: the file it holds (by `id`) and where its corners are. */
  placedLayer?: PsdPlaced;
};

/** A smart object's placing (see `psd-smart.ts`). */
export type PsdPlaced = {
  /** The id of the file in `PsdFile.linkedFiles` it shows. */
  id: string;
  /** What it holds ('raster' for a picture); needed to write one. */
  type?: 'unknown' | 'vector' | 'raster' | 'image stack';
  /** The size of the file it holds, in its pixels. */
  width?: number;
  height?: number;
  /** Its corners in pixels of the file: top left, top right, bottom right, bottom left. */
  transform: number[];
  /** The same, after a distort or perspective. */
  nonAffineTransform?: number[];
  warp?: PsdPlacedWarp;
  /** Smart filters on it. */
  filter?: {
    enabled?: boolean;
    /** The rest are needed to write them. */
    validAtPosition?: boolean;
    maskEnabled?: boolean;
    maskLinked?: boolean;
    maskExtendWithWhite?: boolean;
    list?: unknown[];
  };
};

/** A smart object's warp: a named one by how much, or a custom mesh of points over `bounds`. */
export type PsdPlacedWarp = {
  style?: string;
  value?: number;
  perspective?: number;
  perspectiveOther?: number;
  rotate?: string;
  bounds?: Record<'top' | 'left' | 'bottom' | 'right', PsdUnits>;
  uOrder?: number;
  vOrder?: number;
  customEnvelopeWarp?: { meshPoints: { x: number; y: number }[] };
};

/** A file a smart object holds: its bytes when embedded. */
export type PsdLinkedFile = {
  id: string;
  name?: string;
  /** Its kind as four letters ('png '). */
  type?: string;
  data?: Uint8Array;
};

/** Photoshop's Blend If: gray (composite) and per channel, this layer's (source) and the underlying (destination). */
export type PsdBlendingRanges = {
  compositeGrayBlendSource: number[];
  compositeGraphBlendDestinationRange: number[];
  ranges: { sourceRange: number[]; destRange: number[] }[];
};

/** A pattern the file holds: one repeat of it. */
export type PsdPattern = {
  id: string;
  name: string;
  x: number;
  y: number;
  bounds: { x: number; y: number; w: number; h: number };
  data: Uint8Array;
};

export type PsdFile = {
  width: number;
  height: number;
  /** Layers bottom first; none in a flattened file. */
  children?: PsdLayer[];
  /** Every layer drawn together. */
  imageData?: PsdPixels;
  /** The file's global light, for effects that use it. */
  imageResources?: { globalAngle?: number; globalAltitude?: number };
  /** The files its smart objects hold. */
  linkedFiles?: PsdLinkedFile[];
  /** The patterns its layers repeat, as straight RGBA. */
  patterns?: PsdPattern[];
};

/** The engine's blend modes by Photoshop's name (all 27, RT-135). */
const FROM_PSD: Record<string, BlendMode> = {
  normal: 'source-over',
  'pass through': 'source-over',
  dissolve: 'dissolve',
  darken: 'darken',
  multiply: 'multiply',
  'color burn': 'color-burn',
  'linear burn': 'linear-burn',
  'darker color': 'darker-color',
  lighten: 'lighten',
  screen: 'screen',
  'color dodge': 'color-dodge',
  'linear dodge': 'linear-dodge',
  'lighter color': 'lighter-color',
  overlay: 'overlay',
  'soft light': 'soft-light',
  'hard light': 'hard-light',
  'vivid light': 'vivid-light',
  'linear light': 'linear-light',
  'pin light': 'pin-light',
  'hard mix': 'hard-mix',
  difference: 'difference',
  exclusion: 'exclusion',
  subtract: 'subtract',
  divide: 'divide',
  hue: 'hue',
  saturation: 'saturation',
  color: 'color',
  luminosity: 'luminosity',
};

/** A Photoshop blend mode as the engine's; null for one it doesn't have. */
export const blendFromPsd = (mode: string | undefined): BlendMode | null =>
  mode === undefined ? 'source-over' : (FROM_PSD[mode] ?? null);

/**
 * As `blendFromPsd`, for what the canvas draws alone (a layer style's
 * effects): null for a mode it doesn't have (`CANVAS_BLEND_MODES`).
 */
export function canvasBlendFromPsd(mode: string | undefined): string | null {
  const blend = blendFromPsd(mode);
  return isCanvasBlend(blend) ? blend : null;
}

/** The engine's blend mode as Photoshop's (each has one). */
export function blendToPsd(blend: unknown): string {
  for (const [psd, engine] of Object.entries(FROM_PSD)) {
    if (engine === blend && psd !== 'pass through') return psd;
  }
  return 'normal';
}
