import {
  CELL_NUMBERS,
  type CellPage,
  CUT,
  cellPages,
  HAIR,
} from '../core/cell-pages';
import { type FlatFaces, shownCells } from '../core/face-cells';
import { type Affine, affineStretch } from '../core/place/affine';
import type { Size } from '../core/types';
import { createCanvas } from './canvas';
import { holdWorking } from './memory-budget';

/*
 * Worker only. A 3D object's faces drawn many to a page, for a sink that
 * lays a page's at once (`DrawSink.faces`). One by one each face was two
 * uploads and four submits, which is where nearly all of a 3D object's
 * time went (20 to 58 s at 24 MP on a Mac: docs/build/items/E-22.md). A
 * page is a canvas like any other of the engine's, each face drawn on it
 * by the calls it was drawn with alone, only moved to its cell: the parts
 * of it that show (`core/face-cells.ts`), put side by side
 * (`core/cell-pages.ts`). The GPU's sink and the exact one read the same
 * pages.
 */

/** A flat face of a 3D object: its loops in the drawing's own space, its color (`#rrggbb`), and how wide a hair of it is drawn round it. */
export type Face = {
  loops: readonly (readonly { x: number; y: number }[])[];
  color: string;
  hair: number;
};

/** A page as it is handed over: read it before the next. */
export type FacePage = {
  canvas: OffscreenCanvas;
  /** How far across the canvas goes, and how far down its cells reach. */
  width: number;
  height: number;
  /** Its cells, `CELL_NUMBERS` each (`CellPages.cells`), in the order they are laid. */
  cells: Int32Array;
  from: number;
  to: number;
};

/**
 * A page's side in pixels, the pixels a cell of its own costs (a box's
 * drawing against the blending of its pixels, on a Mac:
 * docs/build/items/E-22.md, 2), and the side of the tiles hidden faces are
 * found by; the two sides null: by how many faces there are (`sidesFor`).
 */
export type FacePaging = {
  side: number | null;
  join: number;
  tile: number | null;
};
const USUAL: FacePaging = { side: null, join: 4096, tile: null };

/**
 * A page's side and a tile's, in pixels, for so many faces. The numbers a
 * canvas places a corner by are finer the smaller it is, so on a page of
 * 2,048 px half as many edge pixels come out otherwise than with the face
 * drawn alone as on one of 4,096, and as fast. Tens of thousands of faces,
 * nearly all behind others and few pixels across, fill hundreds of pages,
 * each a copy and a pass: larger pages then, and smaller tiles, which find
 * more hidden (96,000 faces at 24 MP on a Mac: 0.8 s, 1.2 on small pages).
 */
const sidesFor = (faces: number) =>
  faces > 20_000 ? { side: 4096, tile: 16 } : { side: 2048, tile: 32 };

let paging: FacePaging = USUAL;

/** Bench only: pages and tiles small enough for a small picture to have many of; none, as the editor always has them. */
export function pageFaces(given: Partial<FacePaging> | null) {
  paging = { ...USUAL, ...given };
}

/** The bytes a page `width` × `height` holds, on a canvas or a texture of four bytes a pixel. */
export const pageBytes = (width: number, height: number) => width * height * 4;

/** The faces' corners in the picture's pixels. */
function flatFaces(faces: readonly Face[], transform: Affine): FlatFaces {
  const [a, b, c, d, e, f] = transform;
  let loops = 0;
  let points = 0;
  for (const face of faces) {
    loops += face.loops.length;
    for (const loop of face.loops) points += loop.length;
  }
  const flat = {
    points: new Float64Array(points * 2),
    loops: new Int32Array(loops + 1),
    faces: new Int32Array(faces.length + 1),
  };
  let loop = 0;
  let point = 0;
  faces.forEach((face, i) => {
    for (const corners of face.loops) {
      for (const { x, y } of corners) {
        flat.points[point * 2] = a * x + c * y + e;
        flat.points[point * 2 + 1] = b * x + d * y + f;
        point++;
      }
      flat.loops[++loop] = point;
    }
    flat.faces[i + 1] = loop;
  });
  return flat;
}

/**
 * `faces`, each over the ones before it, drawn through `transform` (their
 * space to the pixels of a picture of `size`) on pages, each handed to
 * `lay` in turn: a face's fill, then the hair round it, in its color.
 * What is behind other faces is not drawn.
 */
export function drawFacePages(
  faces: readonly Face[],
  transform: Affine,
  size: Size,
  lay: (page: FacePage) => void,
) {
  const usual = sidesFor(faces.length);
  const { join } = paging;
  const side = paging.side ?? usual.side;
  const tile = paging.tile ?? usual.tile;
  const hair = faces.reduce((most, face) => Math.max(most, face.hair), 0);
  const shown = shownCells(flatFaces(faces, transform), size, {
    tile,
    join,
    reach: (hair / 2) * affineStretch(transform),
  });
  const { cells, pages, width, height } = cellPages(shown, side);
  if (!pages.length) return;
  const held = pageBytes(width, height);
  let canvas: OffscreenCanvas | null = null;
  holdWorking(held);
  try {
    const [made, context] = createCanvas(width, height);
    canvas = made;
    context.lineCap = 'butt';
    context.lineJoin = 'round';
    for (const page of pages) {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, width, height);
      drawCells(context, faces, transform, cells, page);
      lay({
        canvas: made,
        width,
        height: page.height,
        cells,
        from: page.from,
        to: page.to,
      });
    }
  } finally {
    // Its pixels go now, not whenever the canvas is collected.
    if (canvas) canvas.width = 0;
    holdWorking(-held);
  }
}

/** A page's cells, each its face drawn where the cell is, clipped to it where the face goes past it. */
function drawCells(
  context: OffscreenCanvasRenderingContext2D,
  faces: readonly Face[],
  [a, b, c, d, e, f]: Affine,
  cells: Int32Array,
  { from, to }: CellPage,
) {
  for (let cell = from; cell < to; cell++) {
    const at = cell * CELL_NUMBERS;
    const across = cells[at + 4];
    const down = cells[at + 5];
    const { loops, color, hair } = faces[cells[at + 6]];
    const kind = cells[at + 7];
    if (kind & CUT) {
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.beginPath();
      context.rect(across, down, cells[at + 2], cells[at + 3]);
      context.clip();
    }
    context.setTransform(
      a,
      b,
      c,
      d,
      e + across - cells[at],
      f + down - cells[at + 1],
    );
    context.beginPath();
    for (const loop of loops) {
      for (let i = 0; i < loop.length; i++) {
        if (i) context.lineTo(loop[i].x, loop[i].y);
        else context.moveTo(loop[i].x, loop[i].y);
      }
      context.closePath();
    }
    if (kind & HAIR) {
      context.lineWidth = hair;
      context.strokeStyle = color;
      context.stroke();
    } else {
      context.fillStyle = color;
      context.fill('evenodd');
    }
    if (kind & CUT) context.restore();
  }
}
