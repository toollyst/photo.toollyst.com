/** Width and height in pixels. */
export type Size = { width: number; height: number };

/** A rectangle in 0–1 units of the image it sits on. */
export type Rect = { x: number; y: number; width: number; height: number };

/**
 * Where an overlay sits: a box in 0–1 units of the image, turned `rotation`
 * degrees (clockwise) about its center. It may reach past the edges.
 */
export type Placement = Rect & { rotation: number };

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
};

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
