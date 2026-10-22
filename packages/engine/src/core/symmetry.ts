import type { Brush, Stroke } from './types';

/*
 * Photoshop's paint symmetry: each stroke painted again mirrored across
 * axes or turned round a center, as the brush draws. The copies are made as
 * the layer is drawn, so a stroke changed changes its copies. Pure.
 */

export type SymmetryKind =
  | 'none'
  | 'vertical'
  | 'horizontal'
  | 'dual'
  | 'diagonal'
  | 'radial'
  | 'mandala';

export const SYMMETRY_KINDS: readonly SymmetryKind[] = [
  'none',
  'vertical',
  'horizontal',
  'dual',
  'diagonal',
  'radial',
  'mandala',
];

/**
 * Where the axes are: their center (0–1 of the picture), how far they are
 * turned (degrees, clockwise) and, radial and mandala, how many segments.
 */
export type Symmetry = {
  kind: SymmetryKind;
  x: number;
  y: number;
  angle: number;
  segments: number;
};

/** One copy: turned by `turn` degrees, or mirrored across the axis at `mirror` degrees (clockwise from across). */
type Copy = { turn: number } | { mirror: number };

export const MIN_SEGMENTS = 2;
export const MAX_SEGMENTS = 12;

function copiesOf({ kind, angle, segments }: Symmetry): Copy[] {
  const n = Math.round(
    Math.min(MAX_SEGMENTS, Math.max(MIN_SEGMENTS, segments)),
  );
  switch (kind) {
    case 'vertical':
      return [{ turn: 0 }, { mirror: 90 + angle }];
    case 'horizontal':
      return [{ turn: 0 }, { mirror: angle }];
    case 'dual':
      return [
        { turn: 0 },
        { mirror: 90 + angle },
        { mirror: angle },
        { turn: 180 },
      ];
    // From the bottom left to the top right.
    case 'diagonal':
      return [{ turn: 0 }, { mirror: angle - 45 }];
    case 'radial':
      return Array.from({ length: n }, (_, k) => ({ turn: (k * 360) / n }));
    case 'mandala':
      return Array.from({ length: n }, (_, k) => [
        { turn: (k * 360) / n },
        { mirror: 90 + angle + (k * 180) / n },
      ]).flat();
    default:
      return [{ turn: 0 }];
  }
}

const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** The brush of a copy: its tip turned or mirrored with the stroke. */
function brushOf(brush: Brush, copy: Copy): Brush {
  const angle = brush.angle ?? 0;
  if ('turn' in copy) {
    // A tip that follows the stroke turns with it already.
    return brush.follow ? brush : { ...brush, angle: wrap(angle + copy.turn) };
  }
  // Mirrored, the tip's own up and down change places.
  return {
    ...brush,
    angle: wrap(brush.follow ? -angle : 2 * copy.mirror - angle),
    flipY: !brush.flipY,
  };
}

/**
 * Each of `strokes` with its copies (itself first), on a `width` ×
 * `height` picture: the copies are made in pixels, so a mirror is true
 * on a picture that is not square.
 */
export function symmetricStrokes(
  strokes: readonly Stroke[],
  symmetry: Symmetry,
  width: number,
  height: number,
): Stroke[][] {
  const copies = copiesOf(symmetry);
  const cx = symmetry.x * width;
  const cy = symmetry.y * height;
  const maps = copies.map((copy) => {
    if ('turn' in copy) {
      const t = (copy.turn * Math.PI) / 180;
      return [Math.cos(t), -Math.sin(t), Math.sin(t), Math.cos(t)];
    }
    const t = (2 * copy.mirror * Math.PI) / 180;
    return [Math.cos(t), Math.sin(t), Math.sin(t), -Math.cos(t)];
  });
  return strokes.map((stroke) =>
    copies.map((copy, index) => {
      if (index === 0 && 'turn' in copy && copy.turn === 0) return stroke;
      const [a, b, c, d] = maps[index];
      const points = stroke.points.slice();
      for (let i = 0; i + 1 < points.length; i += 2) {
        const dx = points[i] * width - cx;
        const dy = points[i + 1] * height - cy;
        points[i] = (cx + a * dx + b * dy) / width;
        points[i + 1] = (cy + c * dx + d * dy) / height;
      }
      return {
        ...stroke,
        points,
        ...(stroke.brush ? { brush: brushOf(stroke.brush, copy) } : {}),
      };
    }),
  );
}
