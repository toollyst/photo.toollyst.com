/** Width and height in pixels. */
export type Size = { width: number; height: number };

/** A rectangle in 0–1 units of the image it sits on. */
export type Rect = { x: number; y: number; width: number; height: number };

/**
 * Where an overlay sits: a box in 0–1 units of the image, turned `rotation`
 * degrees (clockwise) about its center. It may reach past the edges.
 *
 * The rest is optional and left out when unused, so older documents read the
 * same. A point of the box (0–1 of it) lands on the image as: warp, then
 * corners (both pictures only: image and Pixels), then mirror, slant and
 * turn about the box's middle (`core/placement.ts`).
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
export type WarpMesh = { columns: number; rows: number; points: number[] };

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

/**
 * One brush stroke, in 0–1 units of the image so it lands on the same pixels
 * at any size. `size` is the brush diameter in % of the image's shorter side.
 */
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
  /** Liquify only: what the brush does to the picture under it. */
  mode?: LiquifyMode;
  /** Liquify only: 1–100, how strongly. */
  strength?: number;
};

/**
 * What a liquify stroke does: `push` drags the picture along the stroke
 * (forward warp), `bloat` swells it from the brush's middle, `pucker` pulls
 * it in, `twirl` turns it clockwise and `restore` brings back the original.
 */
export type LiquifyMode = 'push' | 'bloat' | 'pucker' | 'twirl' | 'restore';

/** The channels a curve can bend: all of them at once, or one. */
export type CurveChannel = 'rgb' | 'red' | 'green' | 'blue';

/**
 * A tone curve per channel: points as flat x, y pairs in 0–1, sorted by x,
 * from the darkest input to the brightest. `[0, 0, 1, 1]` changes nothing.
 * The red, green and blue curves apply first, then the `rgb` one.
 */
export type Curve = Record<CurveChannel, number[]>;

/**
 * A color lookup table loaded from a file: its name and the table on the
 * stored grid as base64 (`core/lut.ts`). Empty `data` is no table.
 */
export type Lut = { name: string; data: string };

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
};
