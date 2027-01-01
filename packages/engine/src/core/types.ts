import type { Area } from './area/area';
import type { PatternName } from './paint/pattern';
import type { Symmetry } from './path/symmetry';
import type { WarpStyle } from './place/warp-styles';
/** Width and height in pixels. */
export type Size = { width: number; height: number };

/**
 * Where a part of a picture lies in the whole of it: its top left corner,
 * in the whole's pixels.
 */
export type PartOf = { x: number; y: number; whole: Size };

/** A rectangle in 0–1 units of the image it sits on. */
export type Rect = { x: number; y: number; width: number; height: number };

/**
 * Where an overlay sits: a box in 0–1 units of the image, turned `rotation`
 * degrees (clockwise) about its center. It may reach past the edges.
 *
 * The rest is optional and left out when unused, so older documents read the
 * same. A point of the box (0–1 of it) lands on the image as: warp, then
 * corners (both pictures only: image and Pixels), then mirror, slant and
 * turn about the box's middle (`core/place/placement.ts`).
 */
export type Placement = Rect & {
  rotation: number;
  /** Mirrored left to right, about the box's middle. */
  flipX?: boolean;
  /** Mirrored top to bottom, about the box's middle. */
  flipY?: boolean;
  /** Slant in degrees: verticals lean right for more (x += tan · y). */
  skewX?: number;
  /** Slant in degrees: horizontals lean down for more (y += tan · x). */
  skewY?: number;
  /**
   * Perspective: where the picture's corners land, top left, top right,
   * bottom right, bottom left, as x, y pairs in 0–1 of the box.
   */
  corners?: number[];
  /** A mesh the picture is bent through, in 0–1 of the box. */
  warp?: WarpMesh;
};

/**
 * A warp: `columns` × `rows` points, row by row from the top left, as flat
 * x, y pairs in 0–1 of the box. The picture's grid point at column i, row j
 * goes to point (i, j); between them it bends smoothly through the points.
 */
export type WarpMesh = {
  columns: number;
  rows: number;
  points: number[];
  /**
   * The box before the warp grew it to hold the bent picture, in 0–1 of
   * the box now: taking the warp off, or putting another on, starts there.
   */
  frame?: Rect;
  /** The ready-made warp it is as it was made, for its bend to be another; gone once its points are moved by hand. */
  made?: WarpMade;
};

/** A ready-made warp (`WARP_STYLES`) and how it was bent. */
export type WarpMade = {
  style: WarpStyle;
  bend: number;
  horizontal?: number;
  vertical?: number;
  axis?: 'horizontal' | 'vertical';
};

/**
 * A page of a design, as Illustrator's artboards: a named rectangle in
 * pixels of the canvas (the picture after its canvas steps). Each saves as
 * an image, a PDF page or an SVG file of its own.
 */
export type Artboard = {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** A line from (x1, y1) to (x2, y2), in 0–1 units of the image it sits on. */
export type Line = { x1: number; y1: number; x2: number; y2: number };

/** What a stroke that rubs the picture does (`retouch/rub.ts`). */
export type RubMode = 'smudge' | 'blur' | 'sharpen';

/** What dodge and burn (and the sponge) does under its brush. */
export type ToneMode = 'dodge' | 'burn' | 'desaturate' | 'saturate';
/** The tones dodge and burn changes most. */
export type ToneRange = 'shadows' | 'midtones' | 'highlights';

/**
 * One brush stroke, in 0–1 units of the image so it lands on the same pixels
 * at any size. `size` is the brush diameter in % of the image's shorter side.
 */
/** How a copying stroke's source is scaled, flipped and turned as it lands. */
export type CloneTransform = { width: number; height: number; angle: number };

export type Stroke = {
  erase: boolean;
  size: number;
  points: number[];
  /** Paint color (`#rrggbb`); masks ignore it. */
  color?: string;
  /** 0–100: how much the edge fades, from hard to fully soft. */
  soft?: number;
  /**
   * Retouching that copies (clone stamp, healing brush): where the first
   * point takes its pixels from, in 0–1 units. The rest of the stroke keeps
   * the same offset. Left out, a healing stroke finds a source itself.
   */
  from?: { x: number; y: number };
  /**
   * Healing: `from` was found by itself, the best place for it (1) or the
   * second, third … best. Left out, it was put there by hand.
   */
  found?: number;
  /**
   * Retouching that copies, as Photoshop's Clone Source panel: the source
   * scaled (width and height, % of it; less than 0 flips) and turned
   * (degrees, clockwise) about its point as it lands. Left out, as it is.
   */
  fromTransform?: CloneTransform;
  /** Liquify only: what the brush does to the picture under it. */
  mode?: LiquifyMode;
  /** Liquify and rubbing: 1–100, how strongly. */
  strength?: number;
  /** Rubbing only: what the stroke does. With `color`, a smudge starts with that on the finger. */
  rub?: RubMode;
  /**
   * Masks and retouching: how much of what is under it a stroke takes at
   * the most (1–99, %; a brush's opacity). It is no more where it crosses itself, and
   * the next stroke takes as much again of what is left. Left out, all.
   */
  cover?: number;
  /** Dodge and burn only: what this stroke does, and to which tones. Left out, what its layer is set to. */
  tone?: ToneMode;
  range?: ToneRange;
  /** A pen's pressure at each point, 0–1 (one for each x, y pair). */
  pressure?: number[];
  /**
   * How a pen leans at each point, x and y for each: toward where, and how
   * far (0 upright, 1 flat), of the picture's own right and down.
   */
  tilt?: number[];
  /**
   * Paint and brush masks: reaches only what is like the color under the
   * brush (Lightroom's Auto Mask, Photoshop's Background Eraser and Color
   * Replacement), this far apart (ΔE, 1–100).
   */
  autoMask?: number;
  /** With `autoMask`: compared with the color where the stroke began, not as it goes. */
  sampleOnce?: boolean;
  /**
   * With `autoMask`, on the mask of a layer that draws something: compared
   * with what shows under that layer, not with what it draws.
   */
  autoMaskUnder?: boolean;
  /** With `autoMask`: only what joins the stroke's path (Photoshop's Limits: Contiguous). */
  contiguous?: boolean;
  /** Paint only: painted again across these, in place of its layer's own symmetry. */
  symmetry?: Symmetry;
  /** Paint only: what was selected as it was painted, its own shapes and pixels. Nothing of it is past that. */
  within?: Area;
  /**
   * Paint only: laid with what is clear on its layer locked (Photoshop's
   * Lock transparent pixels). It colors what is painted there already, no
   * more nor less of it covered than before.
   */
  onPaint?: boolean;
  /**
   * Paint only: the brush, as Photoshop's Brush Settings. Left out, a plain
   * round brush draws the stroke as one line.
   */
  brush?: Brush;
};

/** A brush stroke's texture: grain, canvas weave, rough paper, or a pattern's. */
export type BrushTexture = 'noise' | 'canvas' | 'paper' | PatternName;
/** Or a picture that repeats, kept as an asset as a tip is: as light as that has paint. */
export type BrushGrain = BrushTexture | `asset:${string}`;

/** How a texture meets the paint, as Photoshop's texture modes. */
export type TextureMode =
  | 'multiply'
  | 'subtract'
  | 'darken'
  | 'overlay'
  | 'color-dodge'
  | 'color-burn'
  | 'linear-burn'
  | 'hard-mix'
  | 'height'
  | 'linear-height';

/** How a stroke's paint meets what is painted already. */
export type BrushBlend =
  | 'normal'
  | 'behind'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten';

/**
 * A brush, as Photoshop's Brush Settings: the tip and its spacing, how
 * each dab varies (shape dynamics, scattering, color dynamics, transfer),
 * texture, wet edges, smoothing. Every value is optional; percentages are
 * 0–100 unless said.
 */
export type Brush = {
  /** How much of the tip is solid before its edge fades (100 hard). */
  hardness?: number;
  /** Dab to dab, in % of the tip's size (1–1000; 25 by default). */
  spacing?: number;
  /** The tip's height over its width (1–100). */
  roundness?: number;
  /** Degrees the tip is turned. */
  angle?: number;
  /** A pencil: every pixel all in or all out, no smoothing at the edge. */
  aliased?: boolean;
  /** The most paint a stroke lays, however often its dabs overlap. */
  opacity?: number;
  /** How much paint each dab lays: low flow builds up where dabs overlap. */
  flow?: number;
  /** Shape dynamics. */
  sizeJitter?: number;
  /** The smallest a dab gets from jitter, pressure or fade. */
  minSize?: number;
  angleJitter?: number;
  roundnessJitter?: number;
  /** Dabs the tip size shrinks over to its smallest (0 none): a taper. */
  fade?: number;
  /** Pressure makes dabs smaller (size) and lighter (opacity). */
  pressureSize?: boolean;
  pressureOpacity?: boolean;
  /** How much a leaning pen draws the tip out the way it leans, as a pencil's side does (0–100). */
  tilt?: number;
  /** The stroke grows out of nothing, and thins into it, over so much of its length, in % of the tip's size (0–2000). */
  taperIn?: number;
  taperOut?: number;
  /** The tip follows the stroke's direction. */
  follow?: boolean;
  /** Scattering: how far dabs stray from the line, in % of their size (0–1000). */
  scatter?: number;
  /** Scattering along the line too, not only across it (Both Axes). */
  scatterBoth?: boolean;
  /** Dabs at each step (1–16). */
  count?: number;
  /** Color dynamics, per dab. */
  hueJitter?: number;
  saturationJitter?: number;
  brightnessJitter?: number;
  /** How far dabs may turn toward `secondColor`. */
  colorJitter?: number;
  secondColor?: string;
  /** The color made purer (up to 100) or greyer (down to −100) for the whole stroke. */
  purity?: number;
  /** Transfer. */
  opacityJitter?: number;
  flowJitter?: number;
  texture?: BrushGrain;
  /** The texture's size, in % of the picture's shorter side (0.1–100). */
  textureScale?: number;
  /** How deep the texture cuts into the paint. */
  textureDepth?: number;
  /** How the texture meets the paint (multiply by default). */
  textureMode?: TextureMode;
  /** The texture's light and dark swapped. */
  textureInvert?: boolean;
  /** The texture made lighter or darker (−150–150) and its contrast (−50–100). */
  textureBrightness?: number;
  textureContrast?: number;
  /** The texture cut into each dab as it is laid, not the stroke after (Texture Each Tip). */
  textureEachTip?: boolean;
  /** Each tip's depth varies by up to this much (each tip only). */
  textureDepthJitter?: number;
  /** The least a tip's depth is when it varies (each tip only). */
  textureMinDepth?: number;
  /** Noise in the tip's soft edge: each pixel there all paint or none. */
  noise?: boolean;
  /** Paint pools at the stroke's edges, as watercolor does. */
  wetEdges?: boolean;
  /** Evens out a shaky line before it is painted. */
  smoothing?: number;
  blend?: BrushBlend;
  /**
   * Pattern stamp: the stroke paints this pattern, fixed to the picture,
   * instead of its color (its color is the pattern's, unless `patternColor`).
   */
  pattern?: PatternName;
  patternColor?: string;
  /** The pattern's other color; see-through when not given. */
  patternBackground?: string;
  /** One repeat's width, % of the picture's shorter side (0.5–100; 5). */
  patternSize?: number;
  /** Degrees the pattern is turned. */
  patternAngle?: number;
  /**
   * Mixer brush (Photoshop's): each dab picks up the wet paint under it and
   * mixes it with the paint the brush is loaded with (the stroke's color).
   */
  mixer?: boolean;
  /** How much paint the brush picks up from the canvas (0 a dry brush; 50). */
  wet?: number;
  /** How much paint the brush is loaded with: low runs out sooner (100 never; 50). */
  load?: number;
  /** Canvas paint over loaded paint in what the brush lays (50). */
  mix?: number;
  /** Picks up from everything under the layer, not only the layer's own paint. */
  sampleAll?: boolean;
  /** Keeps what it picked up for the next stroke instead of being cleaned. */
  dirty?: boolean;
  /**
   * A sampled tip (Photoshop's Define Brush Preset, `core/brush/brush-tip.ts`):
   * a picture's paint instead of the round tip, its longer side the size.
   */
  tip?: string;
  /** Brush Tip Shape's Flip X and Flip Y: the tip mirrored across, or up and down. */
  flipX?: boolean;
  flipY?: boolean;
  /** Shape dynamics: each dab flipped across, or up and down, at random. */
  flipXJitter?: boolean;
  flipYJitter?: boolean;
  /** Dual brush: a second tip's marks along the stroke cut into the first's. */
  dual?: boolean;
  /** The second tip: sampled, or round when not given. */
  dualTip?: string;
  /** The second tip's size, % of the brush's (1–500; 50). */
  dualSize?: number;
  /** The second tip's spacing, % of its size (1–1000; 25). */
  dualSpacing?: number;
  /** How far the second tip's dabs stray, % of their size (0–1000). */
  dualScatter?: number;
  /** The second tip's dabs at each step (1–16). */
  dualCount?: number;
  /** How the second tip's marks meet the first's (multiply by default). */
  dualBlend?: DualBlend;
  /**
   * What a brush that is kept was made for, not a stroke's: how wide it is
   * at first, and how wide one of its texture is, in pixels of a picture.
   */
  madeSize?: number;
  grainWide?: number;
};

/** How a dual brush's second tip meets the first, as Photoshop's modes. */
export type DualBlend =
  | 'multiply'
  | 'darken'
  | 'color-burn'
  | 'linear-burn'
  | 'hard-mix';

/**
 * What a liquify stroke does: `push` drags the picture along the stroke
 * (forward warp), `push-left` and `push-right` to that side of it, `bloat`
 * swells it from the brush's middle, `pucker` pulls it in, `twirl` turns it
 * clockwise and `untwirl` the other way, `restore` brings back the original,
 * `smooth` evens out how it is moved, and `freeze` holds a place still for
 * the strokes after it until one that does `thaw`; `invert` holds what isn't
 * held and lets go of what is.
 */
export type LiquifyMode =
  | 'push'
  | 'bloat'
  | 'pucker'
  | 'twirl'
  | 'restore'
  | 'smooth'
  | 'untwirl'
  | 'push-left'
  | 'push-right'
  | 'freeze'
  | 'thaw'
  | 'invert';

/** The channels a curve can bend: all of them at once, or one. */
export type CurveChannel = 'rgb' | 'red' | 'green' | 'blue';

/**
 * A tone curve per channel: points as flat x, y pairs in 0–1, sorted by x,
 * from the darkest input to the brightest. `[0, 0, 1, 1]` changes nothing.
 * The red, green and blue curves apply first, then the `rgb` one.
 */
export type Curve = Record<CurveChannel, number[]>;

/**
 * A color lookup table loaded from a file: its name and the asset that
 * holds the table, the file's own grid in floats (`core/color/lut.ts`'s
 * `lutAsset`). An empty `asset` is no table.
 */
export type Lut = { name: string; asset: string };

/**
 * One overlay on the canvas: an engine layer kind with its full set of props.
 * Plain data, so it can be stored, diffed and posted to the render worker.
 */
export type LayerData = {
  /** Unique within its step. Tool fields bind to `<id>.<prop>`. */
  id: string;
  kind: string;
  props: Record<string, unknown>;
};

/** How the final image is encoded. The last `encode` layer in the stack wins. */
export type OutputSettings = {
  /** A MIME type, or `keep` for the source format. */
  format: string;
  /** 1–100. */
  quality: number;
  /** Aim for this file size (in KB) instead of a fixed quality. 0 is off. */
  targetKB: number;
  /** Allow shrinking the image when the quality alone can't reach the target. */
  shrink: boolean;
  /** Fills transparent pixels for formats without alpha (JPEG). */
  matte: string;
  /** PNG in at most `colors` colors, a palette (PNG-8), not full color. */
  png8?: boolean;
  /** GIF and PNG-8: at most this many colors, 2–256. */
  colors?: number;
  /** GIF and PNG-8: mix palette colors for shades the palette lacks. */
  dither?: boolean;
  /** Bits a sample (PNG 8–16, TIFF 8–32); `auto` (the source's) when not given. */
  depth?: 'auto' | 8 | 16 | 32;
  /**
   * The RGB space the numbers are in (an `RGB_SPACES` id), its profile
   * embedded in a JPEG, PNG or TIFF; sRGB (no profile) when not given.
   */
  profile?: string;
};
