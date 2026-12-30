import type { Drawn, InkBox } from './likeness';

/*
 * How the Latin letters of Google's families look, in little: enough to
 * say which few of two thousand faces a line may be set in before any of
 * them is loaded, and without telling anyone what the line says. The table
 * (`faces.bin`, made by `scripts/font-faces.mjs`) has each letter as a mean
 * drawing and how much of a few ways it differs from it. Pure.
 */

/** The letters' mean drawings and the ways they differ, on so many cells across and down. */
type Drawings = {
  cells: number;
  /** How many of the ways there are are used. */
  parts: number;
  mean: Float32Array;
  basis: Float32Array;
};

export type FaceTable = {
  /** The letters it knows, and each face's family and weight. */
  letters: string;
  faces: [family: string, weight: number][];
  /** A letter's drawing is its ink alone: whole, and rough, to look at every face at first. */
  drawings: Drawings;
  rough: Drawings;
  /** How many ways a letter differs in, and how much one of its scores is. */
  parts: number;
  scale: Float32Array;
  scores: Int8Array;
  /** In 64ths of an em: how far on the next letter is, and how far the ink is left, right, up and down of where a letter starts on its baseline. */
  advance: Uint8Array;
  bounds: Int8Array;
};

/** What a space is wide, in ems, in every face. */
const BLANK = 0.25;

type Head = {
  letters: string;
  cells: number;
  parts: number;
  faces: FaceTable['faces'];
};

/** Drawings of so many cells on half as many, in the first ways alone. */
function roughly({ cells, mean, basis }: Drawings, all: number): Drawings {
  const half = cells / 2;
  const parts = Math.ceil(all / 2);
  const size = cells * cells;
  const smaller = (
    from: Float32Array,
    drawings: number,
    which: (i: number) => number,
  ) => {
    const out = new Float32Array(drawings * half * half);
    for (let d = 0; d < drawings; d++)
      for (let p = 0; p < size; p++) {
        const x = (p % cells) >> 1;
        const y = Math.floor(p / cells) >> 1;
        out[(d * half + y) * half + x] += from[which(d) * size + p] / 4;
      }
    return out;
  };
  const letters = mean.length / size;
  return {
    cells: half,
    parts,
    mean: smaller(mean, letters, (i) => i),
    basis: smaller(
      basis,
      letters * parts,
      (i) => Math.floor(i / parts) * all + (i % parts),
    ),
  };
}

export function readFaceTable(file: ArrayBuffer): FaceTable {
  const long = new DataView(file).getUint32(0, true);
  const { letters, cells, parts, faces } = JSON.parse(
    new TextDecoder().decode(new Uint8Array(file, 4, long)),
  ) as Head;
  const count = letters.length;
  const drawing = cells * cells;
  let at = 4 + long;
  const next = (bytes: number) => {
    at += bytes;
    return at - bytes;
  };
  const scale = new Float32Array(file, next(count * parts * 4), count * parts);
  const drawings: Drawings = {
    cells,
    parts,
    mean: Float32Array.from(
      new Uint8Array(file, next(count * drawing), count * drawing),
    ),
    basis: Float32Array.from(
      new Int8Array(
        file,
        next(count * parts * drawing),
        count * parts * drawing,
      ),
    ),
  };
  return {
    letters,
    faces,
    parts,
    scale,
    drawings,
    rough: roughly(drawings, parts),
    scores: new Int8Array(
      file,
      next(faces.length * count * parts),
      faces.length * count * parts,
    ),
    advance: new Uint8Array(
      file,
      next(faces.length * count),
      faces.length * count,
    ),
    bounds: new Int8Array(
      file,
      next(faces.length * count * 4),
      faces.length * count * 4,
    ),
  };
}

export type FaceLike = { family: string; weight: number; like: number };

/** How much each hundredth of an em of tracking a face needs to be as wide counts against it: a line is set with none more often than not. */
export const TRACKED = 0.006;

/** Tracking tighter or looser than this, in ems, is another face. */
export const [TIGHT, LOOSE] = [-0.19, 0.5];

/** So many of the faces most alike are looked at again, and how far a letter may slide then, in ems. */
const LIKELY = 300;
const KERNED = [0, -0.05, 0.05, -0.1, 0.1];

/** The ink above and left of each corner of a pixel, to add up any box of it at once. */
function inkSums({ cover, width, height }: Drawn) {
  const wide = width + 1;
  const sums = new Float64Array(wide * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += cover[y * width + x];
      sums[(y + 1) * wide + x + 1] = sums[y * wide + x + 1] + row;
    }
  }
  /** The same at any place, between corners as they run. */
  return (x: number, y: number) => {
    const px = Math.min(width, Math.max(0, x));
    const py = Math.min(height, Math.max(0, y));
    const [left, top] = [Math.floor(px), Math.floor(py)];
    const [fx, fy] = [px - left, py - top];
    const at = top * wide + left;
    const right = left < width ? 1 : 0;
    const down = top < height ? wide : 0;
    return (
      (sums[at] * (1 - fx) + sums[at + right] * fx) * (1 - fy) +
      (sums[at + down] * (1 - fx) + sums[at + down + right] * fx) * fy
    );
  };
}

/** A drawing gone soft, as one made of fewer pixels than it has cells is. */
function softened(drawing: Float32Array, cells: number) {
  const from = Float32Array.from(drawing);
  for (const [step, next] of [
    [1, cells],
    [cells, 1],
  ]) {
    const was = Float32Array.from(from);
    for (let line = 0; line < cells; line++)
      for (let i = 0; i < cells; i++) {
        const at = line * next + i * step;
        const before = i ? was[at - step] : 0;
        const after = i < cells - 1 ? was[at + step] : 0;
        from[at] = (before + 2 * was[at] + after) / 4;
      }
  }
  drawing.set(from);
}

/**
 * How like each face's own drawing of `text` the ink in `box` is, the most
 * alike first: each letter where the face would have it, on the cells of its
 * drawing. None for a text with more than a few letters the table doesn't
 * have.
 */
export function facesLike(
  table: FaceTable,
  ink: Drawn,
  box: InkBox,
  text: string,
): FaceLike[] {
  const { parts: all, faces, bounds } = table;
  const count = table.letters.length;
  const letters = [...text].map((letter) =>
    letter === ' ' ? -1 : table.letters.indexOf(letter),
  );
  const missing = [...text].filter(
    (letter, i) => letter !== ' ' && letters[i] < 0,
  ).length;
  if (missing * 5 > letters.length || letters.length < 2) return [];
  const high = box.bottom - box.top;
  const sums = inkSums(ink);
  const whole =
    sums(box.right, box.bottom) -
    sums(box.left, box.bottom) -
    sums(box.right, box.top) +
    sums(box.left, box.top);
  const most = table.drawings.cells;
  const drawing = new Float32Array(most * most);
  const corners = new Float64Array((most + 1) * (most + 1));
  /** The ink on the cells of a letter's drawing at a place: how much, and how far it is off the drawing. */
  const seenAt = (
    cells: number,
    left: number,
    top: number,
    kx: number,
    ky: number,
  ) => {
    for (let j = 0; j <= cells; j++)
      for (let i = 0; i <= cells; i++)
        corners[j * (cells + 1) + i] = sums(left + i * kx, top + j * ky);
    let [inked, off] = [0, 0];
    for (let j = 0; j < cells; j++)
      for (let i = 0; i < cells; i++) {
        const c = j * (cells + 1) + i;
        const dark =
          (corners[c + cells + 2] -
            corners[c + cells + 1] -
            corners[c + 1] +
            corners[c]) /
          (kx * ky);
        inked += dark;
        off += Math.abs(dark - drawing[j * cells + i]);
      }
    return [inked, off] as const;
  };
  /** How like a face is, 0–1, each letter up to `slack` ems to a side of where it would stand; null for one that can't be as wide. */
  const likeOf = (
    face: number,
    slack: readonly number[],
    { cells, parts, mean, basis }: Drawings,
  ): number | null => {
    const size = cells * cells;
    const own = face * count;
    const step = (letter: number) =>
      letter < 0 ? BLANK : table.advance[own + letter] / 64;
    /** Where the ink of the line ends, in ems, each letter `track` further on. */
    const extent = (track: number) => {
      let x = 0;
      const ends = { left: 1e9, right: -1e9, up: -1e9, down: -1e9 };
      for (const letter of letters) {
        if (letter >= 0) {
          const at = (own + letter) * 4;
          ends.left = Math.min(ends.left, x + bounds[at] / 64);
          ends.right = Math.max(ends.right, x + bounds[at + 1] / 64);
          ends.up = Math.max(ends.up, bounds[at + 2] / 64);
          ends.down = Math.max(ends.down, bounds[at + 3] / 64);
        }
        x += step(letter) + track;
      }
      return ends;
    };
    const plain = extent(0);
    const tall = plain.up + plain.down;
    if (!(tall > 0.1) || !(plain.right - plain.left > 0.05)) return null;
    const em = high / tall;
    const track =
      ((box.right - box.left) / em - (plain.right - plain.left)) /
      (letters.length - 1);
    if (track < TIGHT || track > LOOSE) return null;
    const { left, up } = extent(track);
    let x = box.left - left * em;
    const base = box.top + up * em;
    let [apart, both, held] = [0, 0, 0];
    for (const letter of letters) {
      const start = x;
      x += (step(letter) + track) * em;
      if (letter < 0) continue;
      const at = (own + letter) * 4;
      const from = start + (bounds[at] / 64) * em;
      const top = base - (bounds[at + 2] / 64) * em;
      const kx = (((bounds[at + 1] - bounds[at]) / 64) * em) / cells;
      const ky = (((bounds[at + 2] + bounds[at + 3]) / 64) * em) / cells;
      if (!(kx > 0) || !(ky > 0)) continue;
      const area = kx * ky;
      for (let p = 0; p < size; p++) drawing[p] = mean[letter * size + p];
      for (let part = 0; part < parts; part++) {
        const share =
          table.scores[(own + letter) * all + part] *
          table.scale[letter * all + part];
        const first = (letter * parts + part) * size;
        for (let p = 0; p < size; p++) drawing[p] += share * basis[first + p];
      }
      if (Math.min(kx, ky) < 1) softened(drawing, cells);
      let best = { apart: Number.POSITIVE_INFINITY, held: 0 };
      let dark = 0;
      for (let p = 0; p < size; p++) {
        drawing[p] = Math.min(255, Math.max(0, drawing[p]));
        dark += drawing[p];
      }
      for (const aside of slack) {
        const [inked, off] = seenAt(cells, from + aside * em, top, kx, ky);
        if (off < best.apart) best = { apart: off, held: inked };
      }
      apart += best.apart * area;
      both += (best.held + dark) * area;
      held += best.held * area;
    }
    // Ink no letter of the face has is as unlike as ink where it isn't.
    const over = Math.max(0, whole - held);
    return (
      1 - (apart + over) / (both + over || 1) - Math.abs(track) * 100 * TRACKED
    );
  };
  const ordered = (
    some: readonly number[],
    slack: readonly number[],
    drawings: Drawings,
  ) =>
    some
      .flatMap((face) => {
        const like = likeOf(face, slack, drawings);
        return like === null ? [] : [{ face, like }];
      })
      .sort((a, b) => b.like - a.like);
  // The table has no kerning: the likely ones again, each letter let slide.
  const likely = ordered([...faces.keys()], [0], table.rough).slice(0, LIKELY);
  return ordered(
    likely.map(({ face }) => face),
    KERNED,
    table.drawings,
  ).map(({ face, like }) => ({
    family: faces[face][0],
    weight: faces[face][1],
    like,
  }));
}
