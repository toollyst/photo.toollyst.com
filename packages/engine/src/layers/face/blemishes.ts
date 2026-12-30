import {
  type Blemish,
  blemishesAt,
  findBlemishes,
} from '../../retouch/blemishes';
import { faceParts } from './points';
import { skinArea } from './skin-mask';

/*
 * The marks on the skin of the faces of a picture (`retouch/blemishes.ts`),
 * each face looked at as large, whatever its size in the photo. Pure.
 */

/** How tall a face is looked at, in cells, and how tall it is at least, in pixels, for its skin to show marks. */
const CELLS = 800;
const LEAST = 240;

/** A face to look at: a part of the picture (RGBA), its place in it, and the face's points (`facePoints`, 0–1 of the picture). */
export type BlemishFace = {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  x: number;
  y: number;
  of: { width: number; height: number };
  points: readonly number[];
};

/** A mark of a face of the picture: its place 0–1, its width as a share of the picture's shorter side, and which face it is on. */
export type FaceBlemish = Blemish & { face: number };

/** The mean of each cell's own pixels. */
function shrunk(
  { data, width }: Pick<BlemishFace, 'data' | 'width'>,
  box: { x: number; y: number; width: number; height: number },
  grid: { width: number; height: number },
) {
  const cells = new Uint8ClampedArray(grid.width * grid.height * 4);
  const kx = box.width / grid.width;
  const ky = box.height / grid.height;
  for (let y = 0; y < grid.height; y++) {
    const top = Math.floor(y * ky);
    const bottom = Math.max(top + 1, Math.floor((y + 1) * ky));
    for (let x = 0; x < grid.width; x++) {
      const left = Math.floor(x * kx);
      const right = Math.max(left + 1, Math.floor((x + 1) * kx));
      let [r, g, b] = [0, 0, 0];
      for (let py = top; py < bottom; py++) {
        for (let px = left; px < right; px++) {
          const from = ((box.y + py) * width + box.x + px) * 4;
          r += data[from];
          g += data[from + 1];
          b += data[from + 2];
        }
      }
      const count = (bottom - top) * (right - left);
      const to = (y * grid.width + x) * 4;
      cells[to] = r / count;
      cells[to + 1] = g / count;
      cells[to + 2] = b / count;
      cells[to + 3] = 255;
    }
  }
  return cells;
}

/** The marks of one face, however faint; none when it is too small to have any that show. */
export function faceBlemishes(part: BlemishFace, face: number): FaceBlemish[] {
  const { of, width, height, points } = part;
  const whole = faceParts(points, of.width, of.height);
  if (!whole) return [];
  const moved = (at: { x: number; y: number }) => ({
    x: at.x - part.x,
    y: at.y - part.y,
  });
  const parts = {
    oval: whole.oval.map(moved),
    eyes: whole.eyes.map((eye) => eye.map(moved)),
    brows: whole.brows.map((brow) => brow.map(moved)),
    lips: whole.lips.map(moved),
    nostrils: whole.nostrils.map(moved),
    nose: moved(whole.nose),
  } as typeof whole;
  const area = skinArea(parts, width, height, CELLS);
  if (!area || area.size < LEAST) return [];
  const { box, grid, mask, size } = area;
  const cell = box.width / grid.width;
  const short = Math.min(of.width, of.height);
  return findBlemishes(shrunk(part, box, grid), {
    ...grid,
    mask,
    face: size / cell,
  }).map((mark) => ({
    ...mark,
    x: (part.x + box.x + (mark.x + 0.5) * cell) / of.width,
    y: (part.y + box.y + (mark.y + 0.5) * cell) / of.height,
    size: (mark.size * cell) / short,
    face,
  }));
}

/** Those that stand out enough (`blemishesAt`), each face for itself. */
export const facesBlemishesAt = <B extends FaceBlemish>(
  marks: readonly B[],
  sensitivity: number,
): B[] =>
  [...new Set(marks.map(({ face }) => face))].flatMap((face) =>
    blemishesAt(
      marks.filter((mark) => mark.face === face),
      sensitivity,
    ),
  );
