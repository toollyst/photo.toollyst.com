/*
 * Illustrator's pattern tiles: how copies of a piece of artwork repeat
 * (Pattern Options' Tile Type): a grid, bricks by row or by column (each
 * row or column moved along by a share of a repeat), or hexes by column or
 * by row. Worked out as one rectangle that, repeated side by side, makes
 * the whole pattern, with where the artwork goes in it: what a canvas
 * pattern repeats. Plain arithmetic.
 */

export const PATTERN_TILINGS = [
  'grid',
  'brick-row',
  'brick-column',
  'hex-column',
  'hex-row',
] as const;

export type PatternTilingKind = (typeof PATTERN_TILINGS)[number];

export type PatternTiling = {
  kind: PatternTilingKind;
  /** Bricks: the share of a repeat each row (or column) moves along: 1/2, 1/3… */
  offset: number;
  /** Space between copies, across and down, as a share of the artwork's size (negative: they overlap). */
  gapX: number;
  gapY: number;
};

/** The rectangle that repeats, and the top-left corners of the artwork in it (copies over its edges too). */
export type TilingRepeat = {
  width: number;
  height: number;
  at: { x: number; y: number }[];
};

/** The least a copy's cell may be, as a share of the artwork: overlap stops short of stacking. */
export const LEAST_CELL = 0.05;

/**
 * Where artwork `w` × `h` goes in the repeat of a tiling: each copy's cell
 * is the artwork and its gap, the artwork in the middle of it. Copies that
 * reach over the repeat's edges are given again from the other side, so
 * the pattern has no seams.
 */
export function tilingRepeat(
  tiling: PatternTiling,
  w: number,
  h: number,
): TilingRepeat {
  const cellW = w * Math.max(LEAST_CELL, 1 + tiling.gapX);
  const cellH = h * Math.max(LEAST_CELL, 1 + tiling.gapY);
  // Bricks come round again after so many rows: 1/3 moves three times.
  const rows = Math.max(
    1,
    Math.min(12, Math.round(1 / (tiling.offset || 0.5))),
  );
  const shift = 1 / rows;
  let width = cellW;
  let height = cellH;
  let cells: { x: number; y: number }[] = [{ x: 0, y: 0 }];
  if (tiling.kind === 'brick-row') {
    height = cellH * rows;
    cells = Array.from({ length: rows }, (_, k) => ({
      x: ((k * shift) % 1) * cellW,
      y: k * cellH,
    }));
  } else if (tiling.kind === 'brick-column') {
    width = cellW * rows;
    cells = Array.from({ length: rows }, (_, k) => ({
      x: k * cellW,
      y: ((k * shift) % 1) * cellH,
    }));
  } else if (tiling.kind === 'hex-column') {
    // Columns three quarters of a cell apart, every other one half down.
    width = cellW * 1.5;
    cells = [
      { x: 0, y: 0 },
      { x: cellW * 0.75, y: cellH / 2 },
    ];
  } else if (tiling.kind === 'hex-row') {
    height = cellH * 1.5;
    cells = [
      { x: 0, y: 0 },
      { x: cellW / 2, y: cellH * 0.75 },
    ];
  }
  const inset = { x: (cellW - w) / 2, y: (cellH - h) / 2 };
  const at: { x: number; y: number }[] = [];
  for (const cell of cells) {
    const x0 = cell.x + inset.x;
    const y0 = cell.y + inset.y;
    for (const dx of [-width, 0, width]) {
      for (const dy of [-height, 0, height]) {
        const x = x0 + dx;
        const y = y0 + dy;
        // Only what reaches into the repeat.
        if (x < width && x + w > 0 && y < height && y + h > 0)
          at.push({ x, y });
      }
    }
  }
  return { width, height, at };
}

/** The layer a fill repeats as its pattern (`fillPatternArt`), by id; none when its pattern is not artwork. */
export function patternArtId(values: Record<string, unknown>): string | null {
  if (values.fillStyle !== 'pattern' || values.fillPattern !== 'art')
    return null;
  const id = values.fillPatternArt;
  return typeof id === 'string' && id ? id : null;
}

/** The picture (an asset, by id) a fill repeats as its pattern (`fillPatternImage`); none when its pattern is not a picture. */
export function patternPictureId(
  values: Record<string, unknown>,
): string | null {
  if (values.fillStyle !== 'pattern' || values.fillPattern !== 'image')
    return null;
  const id = values.fillPatternImage;
  return typeof id === 'string' && id ? id : null;
}

/** How a fill's picture is named among the artwork a layer draws: apart from layer ids. */
export const pictureArt = (assetId: string) => `picture:${assetId}`;

/** The artwork a fill repeats, by its name among a layer's artwork: a layer's id, or a picture's. */
export function patternArtOf(values: Record<string, unknown>): string | null {
  const picture = patternPictureId(values);
  return picture ? pictureArt(picture) : patternArtId(values);
}

/** How a fill of artwork repeats it, from its values. */
export function patternTilingOf(
  values: Record<string, unknown>,
): PatternTiling {
  const kind = PATTERN_TILINGS.find((each) => each === values.fillPatternTile);
  const [, under] = String(values.fillPatternOffset ?? '1/2').split('/');
  return {
    kind: kind ?? 'grid',
    offset: 1 / (Number(under) || 2),
    gapX: (Number(values.fillPatternGapX) || 0) / 100,
    gapY: (Number(values.fillPatternGapY) || 0) / 100,
  };
}
