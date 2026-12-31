/*
 * Looking for small faces (pure). A face landmark model finds faces that
 * take up a fair share of what it is shown (MediaPipe's short-range
 * detector): a person by a window, far from the camera, goes unseen in the
 * whole picture, and so do most of a row of people in a wide one. Shown
 * overlapping squares of it, as large as its shorter side and half that,
 * each half a square apart, every face up to half the shorter side lies
 * whole inside one of them.
 */

type Point = { x: number; y: number };

/** A square of the picture, in its pixels. */
export type FaceTile = { x: number; y: number; side: number };

/** Steps from 0 to `length - side`, `stride` apart, ending at the far edge. */
function starts(length: number, side: number, stride: number): number[] {
  const out: number[] = [];
  for (let at = 0; at + side < length; at += stride) out.push(at);
  out.push(Math.max(0, length - side));
  return out;
}

/** A picture this close to a square is seen as large whole as in a square of it. */
const NEARLY_SQUARE = 1.15;

/** The squares to look in, the larger ones first, row by row. */
export function faceTiles(width: number, height: number): FaceTile[] {
  const [short, long] = [Math.min(width, height), Math.max(width, height)];
  return [
    ...(long > short * NEARLY_SQUARE ? tilesOf(width, height, short) : []),
    ...tilesOf(width, height, Math.round(short / 2)),
  ];
}

function tilesOf(width: number, height: number, side: number): FaceTile[] {
  const stride = Math.round(side / 2);
  const tiles: FaceTile[] = [];
  for (const y of starts(height, side, stride)) {
    for (const x of starts(width, side, stride)) tiles.push({ x, y, side });
  }
  return tiles;
}

/** A face's points from a square (0–1 of it) to the picture (0–1 of it). */
export function fromTile<T extends Point>(
  face: readonly T[],
  tile: FaceTile,
  width: number,
  height: number,
): T[] {
  return face.map((point) => ({
    ...point,
    x: (tile.x + point.x * tile.side) / width,
    y: (tile.y + point.y * tile.side) / height,
  }));
}

const boxOf = (face: readonly Point[]) => ({
  left: Math.min(...face.map((p) => p.x)),
  right: Math.max(...face.map((p) => p.x)),
  top: Math.min(...face.map((p) => p.y)),
  bottom: Math.max(...face.map((p) => p.y)),
});

/**
 * Whether a face found in a square is whole there: not against an edge the
 * picture goes on past (a cut face's points are guesses). 0–1 of the square.
 */
export function wholeInTile(
  face: readonly Point[],
  tile: FaceTile,
  width: number,
  height: number,
  margin = 0.02,
): boolean {
  const box = boxOf(face);
  return (
    (box.left > margin || tile.x === 0) &&
    (box.top > margin || tile.y === 0) &&
    (box.right < 1 - margin || tile.x + tile.side >= width) &&
    (box.bottom < 1 - margin || tile.y + tile.side >= height)
  );
}

/** Of a square a face found fills more than this, there is no room for another. */
const FILLED = 0.6;

/** Whether a face found already (0–1 of the picture) fills a square: nothing else is looked for there. */
export function isFilled(
  tile: FaceTile,
  faces: readonly (readonly Point[])[],
  width: number,
  height: number,
): boolean {
  return faces.some((face) => {
    const { left, right, top, bottom } = boxOf(face);
    const across =
      Math.min(right * width, tile.x + tile.side) -
      Math.max(left * width, tile.x);
    const down =
      Math.min(bottom * height, tile.y + tile.side) -
      Math.max(top * height, tile.y);
    return across > 0 && down > 0 && across * down > FILLED * tile.side ** 2;
  });
}

/** The faces, each once: a face whose middle is inside one kept is the same face. */
export function distinctFaces<T extends Point>(faces: readonly T[][]): T[][] {
  const kept: T[][] = [];
  for (const face of faces) {
    const box = boxOf(face);
    const middle = {
      x: (box.left + box.right) / 2,
      y: (box.top + box.bottom) / 2,
    };
    const seen = kept.some((other) => {
      const around = boxOf(other);
      return (
        middle.x >= around.left &&
        middle.x <= around.right &&
        middle.y >= around.top &&
        middle.y <= around.bottom
      );
    });
    if (!seen) kept.push(face);
  }
  return kept;
}
