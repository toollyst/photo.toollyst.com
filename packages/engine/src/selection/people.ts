import type { PersonPart } from '../core/area/area';
import { fillPolygon } from '../core/path/fill-polygon';
import type { Rect } from '../core/types';
import {
  BROW_A,
  BROW_B,
  EYE_A,
  EYE_B,
  LIPS,
  OVAL,
} from '../layers/face/points';

/*
 * Select People from what two models on the device find in a picture: a
 * person segmentation (each cell's likelihood of background, hair, body
 * skin, face skin, clothes and other things worn, on a grid) and each
 * face's mesh points. The people are told apart here: each joined part of
 * the segmentation is a person, or as many as it holds faces, split
 * between them; they are numbered left to right. A person's parts come
 * from the segmentation (skin, hair, clothes) or the face's points (brows,
 * the whites of the eyes, irises, lips; teeth are the bright, pale pixels
 * between the lips). Plain arithmetic, no canvas.
 */

/**
 * The long side of the copy people are looked for on, wherever they are
 * (a selection drawn in the render worker, get_scene in the window), so
 * both number the same people alike.
 */
export const PEOPLE_SIDE = 1536;

/** The segmentation's classes, in the order of its planes. */
export const PEOPLE_CLASSES = [
  'background',
  'hair',
  'body-skin',
  'face-skin',
  'clothes',
  'others',
] as const;

/** The inner edge of the lips, round from one corner. */
const INNER_LIPS = [
  78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87,
  178, 88, 95,
];
/** One iris: its middle, then four points round it (the eye A side). */
const IRIS_A = [468, 469, 470, 471, 472];
/** The other iris. */
const IRIS_B = [473, 474, 475, 476, 477];

const RUNS = {
  oval: OVAL,
  eyeA: EYE_A,
  eyeB: EYE_B,
  browA: BROW_A,
  browB: BROW_B,
  lips: LIPS,
  innerLips: INNER_LIPS,
  irisA: IRIS_A,
  irisB: IRIS_B,
};

/** The face mesh points Select People keeps of each face, in order. */
export const PERSON_LANDMARKS: readonly number[] = Object.values(RUNS).flat();

type Point = { x: number; y: number };

/** A face's points (flat 0–1 pairs, `PERSON_LANDMARKS`) as its parts, in pixels. */
function partsOf(points: readonly number[], width: number, height: number) {
  let at = 0;
  const parts = {} as Record<keyof typeof RUNS, Point[]>;
  for (const [name, run] of Object.entries(RUNS)) {
    parts[name as keyof typeof RUNS] = run.map((_, i) => ({
      x: points[(at + i) * 2] * width,
      y: points[(at + i) * 2 + 1] * height,
    }));
    at += run.length;
  }
  return parts;
}

/** The face points Select People keeps, flat 0–1 pairs, of a face's 478. */
export function personPoints(landmarks: readonly Point[]): number[] {
  return PERSON_LANDMARKS.flatMap((index) => {
    const point = landmarks[index];
    return point
      ? [
          Math.round(point.x * 10000) / 10000,
          Math.round(point.y * 10000) / 10000,
        ]
      : [0, 0];
  });
}

/**
 * What the models found in a picture: the segmentation on a `width` ×
 * `height` grid (a plane per class, `PEOPLE_CLASSES`, 0–1), and each
 * face's points (`personPoints`, 0–1 of the picture).
 */
export type PeopleFound = {
  width: number;
  height: number;
  classes: Float32Array;
  faces: number[][];
};

/** A person told apart: the box round them (0–1) and their face (index in `faces`, and the box round it), if one was found. */
export type Person = { box: Rect; face: number | null; head?: Rect };

/** The people of a picture: who each grid cell belongs to (-1 no one), and each person, left to right. */
export type People = { labels: Int32Array; persons: Person[] };

/** A cell is a person's when the segmentation is at least this sure. */
const SURE = 0.5;
/** A part smaller than this share of the picture is no one. */
const SPECK = 0.002;

/*
 * The model never answers 0 or 1: on every plane, in every picture, what it
 * is sure isn't there is 1.7% and what it is sure of 91.7%. Read as they
 * are, everyone would let 8% of the background through and hair 9% of what
 * is behind it.
 */
const NONE = 0.025;
const ALL = 0.91;

/** How much of a class a cell is of, from what the model answers. */
const spread = (answer: number) =>
  answer <= NONE ? 0 : answer >= ALL ? 1 : (answer - NONE) / (ALL - NONE);

const plane = (found: PeopleFound, index: number) =>
  found.classes.subarray(
    index * found.width * found.height,
    (index + 1) * found.width * found.height,
  );

/** A face's middle and height on the grid, from its outline. */
function faceOnGrid(points: readonly number[], width: number, height: number) {
  const oval = partsOf(points, width, height).oval;
  const ys = oval.map((p) => p.y);
  const xs = oval.map((p) => p.x);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (top + bottom) / 2,
    size: Math.max(1, bottom - top),
  };
}

/**
 * Tells the people of a picture apart: each joined part of the
 * segmentation is one person, or one per face in it, its cells going to
 * the nearest face (across more than up and down); a face where the
 * segmentation saw no one is a person too. Numbered left to right, by
 * the face, or the middle of the box when there is none.
 */
export function splitPeople(found: PeopleFound): People {
  const { width, height } = found;
  const count = width * height;
  const background = plane(found, 0);
  const sure = (at: number) => 1 - background[at] >= SURE;

  // Joined parts.
  const part = new Int32Array(count).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let start = 0; start < count; start++) {
    if (part[start] >= 0 || !sure(start)) continue;
    const id = sizes.length;
    let size = 0;
    part[start] = id;
    stack.push(start);
    while (stack.length) {
      const at = stack.pop() as number;
      size++;
      const x = at % width;
      const y = (at - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (part[next] < 0 && sure(next)) {
            part[next] = id;
            stack.push(next);
          }
        }
      }
    }
    sizes.push(size);
  }
  const real = sizes.map((size) => size >= SPECK * count);

  // Faces in the parts.
  const faces = found.faces.map((points) => faceOnGrid(points, width, height));
  const facesIn = new Map<number, number[]>();
  const alone: number[] = [];
  faces.forEach((face, index) => {
    const id = partNear(part, real, width, height, face);
    if (id < 0) alone.push(index);
    else facesIn.set(id, [...(facesIn.get(id) ?? []), index]);
  });

  // People: a part each, or a face each in it.
  type Draft = { face: number | null; part: number | null };
  const drafts: Draft[] = [];
  real.forEach((isReal, id) => {
    if (!isReal) return;
    const inPart = facesIn.get(id) ?? [];
    if (!inPart.length) drafts.push({ face: null, part: id });
    for (const face of inPart) drafts.push({ face, part: id });
  });
  for (const face of alone) drafts.push({ face, part: null });

  const labels = new Int32Array(count).fill(-1);
  const draftOf = new Map<number, number[]>();
  drafts.forEach((draft, index) => {
    if (draft.part === null) return;
    draftOf.set(draft.part, [...(draftOf.get(draft.part) ?? []), index]);
  });
  for (let at = 0; at < count; at++) {
    const id = part[at];
    if (id < 0 || !real[id]) continue;
    const owners = draftOf.get(id) as number[];
    if (owners.length === 1) {
      labels[at] = owners[0];
      continue;
    }
    const x = (at % width) + 0.5;
    const y = Math.floor(at / width) + 0.5;
    let best = owners[0];
    let nearest = Number.POSITIVE_INFINITY;
    for (const owner of owners) {
      const face = faces[drafts[owner].face as number];
      const dx = (x - face.x) / face.size;
      const dy = (y - face.y) / face.size;
      const far = dx * dx + 0.15 * dy * dy;
      if (far < nearest) {
        nearest = far;
        best = owner;
      }
    }
    labels[at] = best;
  }

  // Boxes round who is there, not how far their edges fade; then left to
  // right.
  const boxes = drafts.map(() => ({
    left: width,
    top: height,
    right: -1,
    bottom: -1,
  }));
  for (let at = 0; at < count; at++) {
    const owner = labels[at];
    if (owner < 0) continue;
    const x = at % width;
    const y = (at - x) / width;
    const b = boxes[owner];
    b.left = Math.min(b.left, x);
    b.right = Math.max(b.right, x + 1);
    b.top = Math.min(b.top, y);
    b.bottom = Math.max(b.bottom, y + 1);
  }
  growEdges(labels, background, width, height);
  const persons = drafts.map((draft, index) => {
    const b = boxes[index];
    const face = draft.face === null ? null : faces[draft.face];
    const box: Rect =
      b.right > b.left
        ? {
            x: b.left / width,
            y: b.top / height,
            width: (b.right - b.left) / width,
            height: (b.bottom - b.top) / height,
          }
        : faceBox(found.faces[draft.face as number]);
    return {
      box: roundRect(box),
      face: draft.face,
      x: face ? face.x / width : box.x + box.width / 2,
    };
  });
  const order = persons
    .map((_, index) => index)
    .sort((a, b) => persons[a].x - persons[b].x);
  const renumber = new Int32Array(drafts.length).fill(-1);
  order.forEach((index, position) => {
    renumber[index] = position;
  });
  for (let at = 0; at < count; at++) {
    if (labels[at] >= 0) labels[at] = renumber[labels[at]];
  }
  return {
    labels,
    persons: order.map((index) => {
      const { box, face } = persons[index];
      const head =
        face === null ? {} : { head: roundRect(faceBox(found.faces[face])) };
      return { box, face, ...head };
    }),
  };
}

/** The real part a face is in: at its middle, or the nearest within its height. */
function partNear(
  part: Int32Array,
  real: boolean[],
  width: number,
  height: number,
  face: { x: number; y: number; size: number },
): number {
  const cx = Math.floor(face.x);
  const cy = Math.floor(face.y);
  const reach = Math.ceil(face.size);
  let best = -1;
  let nearest = Number.POSITIVE_INFINITY;
  for (let y = cy - reach; y <= cy + reach; y++) {
    for (let x = cx - reach; x <= cx + reach; x++) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const id = part[y * width + x];
      if (id < 0 || !real[id]) continue;
      const far = (x - cx) ** 2 + (y - cy) ** 2;
      if (far < nearest) {
        nearest = far;
        best = id;
      }
    }
  }
  return best;
}

/**
 * Gives the soft edge round each person to the person it is next to: as far
 * as there is any of it, and a cell more, since a pixel drawn between the
 * cells round it still has some in the next one. From corner to corner too,
 * as those four cells are.
 */
function growEdges(
  labels: Int32Array,
  background: Float32Array,
  width: number,
  height: number,
) {
  const theirs: number[] = [];
  for (let at = 0; at < labels.length; at++)
    if (labels[at] >= 0) theirs.push(at);
  const give = (at: number, isTheirs: (near: number) => boolean) => {
    const x = at % width;
    const y = (at - x) / width;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
      for (
        let nx = Math.max(0, x - 1);
        nx <= Math.min(width - 1, x + 1);
        nx++
      ) {
        const near = ny * width + nx;
        if (labels[near] < 0 && isTheirs(near)) labels[near] = labels[at];
      }
    }
  };
  for (let i = 0; i < theirs.length; i++) {
    give(theirs[i], (near) => {
      const some = spread(background[near]) < 1;
      if (some) theirs.push(near);
      return some;
    });
  }
  for (const at of theirs) give(at, () => true);
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

const roundRect = (rect: Rect): Rect => ({
  x: round4(rect.x),
  y: round4(rect.y),
  width: round4(rect.width),
  height: round4(rect.height),
});

/** The box (0–1) round a face's outline. */
function faceBox(points: readonly number[]): Rect {
  const oval = partsOf(points, 1, 1).oval;
  const xs = oval.map((p) => p.x);
  const ys = oval.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** The part of a box on the picture (0–1), as its width and height; none off it. */
const shownOf = ({ x, y, width, height }: Rect): Rect => {
  const left = Math.max(0, x);
  const top = Math.max(0, y);
  return {
    x: left,
    y: top,
    width: Math.max(0, Math.min(1, x + width) - left),
    height: Math.max(0, Math.min(1, y + height) - top),
  };
};

/** How much of two boxes is of both (their overlap over all of them). */
function overlap(a: Rect, b: Rect): number {
  const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (across <= 0 || down <= 0) return 0;
  const both = across * down;
  return both / (a.width * a.height + b.width * b.height - both);
}

/**
 * Which of the people found a selection of one is of (its index): who is
 * most in the box they were picked in, no one when none is; where no box
 * was kept, by their number.
 */
export function personIn(
  persons: readonly Person[],
  { person, box }: { person: number; box?: Rect },
): number | null {
  if (!box) return person < persons.length ? person : null;
  const was = shownOf(box);
  let [most, who]: [number, number | null] = [0, null];
  persons.forEach((each, index) => {
    const share = overlap(shownOf(each.box), was);
    if (share > most) [most, who] = [share, index];
  });
  return who;
}

/** The plane of face skin, which brows, eyes and lips are cut out of. */
const FACE_SKIN = 3;
/** Which segmentation plane each part reads; the rest come from the face points. */
const FROM_SEGMENTATION: Partial<Record<PersonPart, number>> = {
  hair: 1,
  'body-skin': 2,
  'face-skin': FACE_SKIN,
  clothes: 4,
};

const FACE_PARTS: readonly PersonPart[] = [
  'eyebrows',
  'sclera',
  'iris',
  'lips',
  'teeth',
];

const smoothstep = (t: number) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

/** Where each pixel across a picture falls on a grid: the stretches between two cells' middles, and its own place in them. */
function cellsAcross(cells: number, width: number) {
  /** How far each pixel is from the middle of the cell before it to that of the next. */
  const into = new Float64Array(width);
  /** The cell each is in. */
  const cell = new Int32Array(width);
  const stretches: { from: number; to: number; left: number; right: number }[] =
    [];
  for (let x = 0; x < width; x++) {
    const at = Math.min(
      cells - 1,
      Math.max(0, ((x + 0.5) * cells) / width - 0.5),
    );
    const left = Math.floor(at);
    into[x] = at - left;
    cell[x] = Math.min(cells - 1, Math.floor(((x + 0.5) * cells) / width));
    const last = stretches[stretches.length - 1];
    if (last?.left === left) last.to = x + 1;
    else {
      const right = Math.min(cells - 1, left + 1);
      stretches.push({ from: x, to: x + 1, left, right });
    }
  }
  return { into, cell, stretches };
}

/** A row of the picture between two rows of a grid. */
type PlaneRow = {
  /** The planes drawn together: how much of any of them there is. */
  planes: readonly Float32Array[];
  /** All but what they are of. */
  rest: boolean;
  /** Where the row over it starts, and the one under it. */
  top: number;
  bottom: number;
  /** How far down from the first to the second. */
  down: number;
};

/**
 * Draws a row of planes into a mask, smoothly between their cells: a cell is
 * shared out between them, so parts that touch add up and leave no seam.
 * Where there is nothing at all, nothing is worked out, so a large picture
 * costs what is in it.
 */
function drawPlaneRow(
  { planes, rest, top, bottom, down }: PlaneRow,
  { into, cell, stretches }: ReturnType<typeof cellsAcross>,
  out: Uint8ClampedArray,
  start: number,
  only: {
    /** Who each cell is, when only `person` is drawn. */
    labels: Int32Array | null;
    labelRow: number;
    person: number | null;
    /** Only the pixels where `within` is `is`. */
    within: Uint8Array | null;
    is: 0 | 1;
  },
) {
  const { labels, labelRow, person, within, is } = only;
  const inCell = (at: number) => {
    let sum = 0;
    for (const plane of planes) sum += spread(plane[at]);
    return rest ? 1 - sum : sum;
  };
  for (const { from, to, left, right } of stretches) {
    const a = inCell(top + left);
    const b = inCell(top + right);
    const c = inCell(bottom + left);
    const d = inCell(bottom + right);
    if (!(a || b || c || d)) continue;
    for (let x = from; x < to; x++) {
      if (labels && labels[labelRow + cell[x]] !== person) continue;
      const at = start + x;
      if (within && within[at] !== is) continue;
      const fx = into[x];
      const value =
        (a * (1 - fx) + b * fx) * (1 - down) + (c * (1 - fx) + d * fx) * down;
      out[at] = Math.round(Math.min(1, value) * 255);
    }
  }
}

/**
 * Select People's mask on the picture (`pixels`, RGBA, `width` ×
 * `height`): the `parts` of one person (its index in `people`) or of
 * everyone (null). One byte a pixel.
 */
export function peopleMask(
  found: PeopleFound,
  people: People,
  person: number | null,
  parts: readonly PersonPart[],
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height);
  if (person !== null && person >= people.persons.length) return out;
  const gw = found.width;
  const gh = found.height;
  const wanted = parts.includes('person')
    ? [0]
    : parts.flatMap((part) => FROM_SEGMENTATION[part] ?? []);
  const faceSkin = !parts.includes('person') && parts.includes('face-skin');
  const faces =
    person === null
      ? found.faces.map((_, index) => index)
      : people.persons[person].face === null
        ? []
        : [people.persons[person].face as number];

  // What isn't face skin on a face: brows, eyes, lips, from their points.
  const notSkin = faceSkin ? new Uint8Array(width * height) : null;
  if (notSkin) {
    for (const index of faces) {
      const face = partsOf(found.faces[index], width, height);
      for (const outline of [face.browA, face.browB, face.eyeA, face.eyeB]) {
        fillPolygon(outline, width, height, notSkin);
      }
      fillPolygon(face.lips, width, height, notSkin);
    }
  }

  if (wanted.length) {
    const cells = cellsAcross(gw, width);
    // Where a face isn't skin, only the other parts.
    const planesOf = (indexes: number[]) =>
      indexes.map((index) => plane(found, index));
    const drawn: { planes: Float32Array[]; is: 0 | 1 }[] = [
      { planes: planesOf(wanted), is: 0 },
    ];
    if (notSkin) {
      const others = wanted.filter((index) => index !== FACE_SKIN);
      drawn.push({ planes: planesOf(others), is: 1 });
    }
    for (let y = 0; y < height; y++) {
      const gy = Math.min(gh - 1, Math.max(0, ((y + 0.5) * gh) / height - 0.5));
      const y0 = Math.floor(gy);
      const y1 = Math.min(gh - 1, y0 + 1);
      const labelRow =
        Math.min(gh - 1, Math.floor(((y + 0.5) * gh) / height)) * gw;
      if (
        person !== null &&
        !people.labels.subarray(labelRow, labelRow + gw).includes(person)
      ) {
        continue;
      }
      for (const { planes, is } of drawn) {
        const row: PlaneRow = {
          planes,
          // The first plane is what is no one: all but it is anyone.
          rest: wanted[0] === 0,
          top: y0 * gw,
          bottom: y1 * gw,
          down: gy - y0,
        };
        drawPlaneRow(row, cells, out, y * width, {
          labels: person === null ? null : people.labels,
          labelRow,
          person,
          within: notSkin,
          is,
        });
      }
    }
  }

  const fromFaces = parts.filter((part) => FACE_PARTS.includes(part));
  if (!fromFaces.length || parts.includes('person')) return out;
  for (const index of faces) {
    faceFeatures(found.faces[index], fromFaces, pixels, width, height, out);
  }
  return out;
}

/** A face's brows, eye whites, irises, lips or teeth, drawn into `out` (the most of what is there). */
function faceFeatures(
  points: readonly number[],
  parts: readonly PersonPart[],
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  out: Uint8ClampedArray,
) {
  const face = partsOf(points, width, height);
  const xs = face.oval.map((p) => p.x);
  const ys = face.oval.map((p) => p.y);
  const left = Math.max(0, Math.floor(Math.min(...xs)) - 2);
  const top = Math.max(0, Math.floor(Math.min(...ys)) - 2);
  const right = Math.min(width, Math.ceil(Math.max(...xs)) + 2);
  const bottom = Math.min(height, Math.ceil(Math.max(...ys)) + 2);
  const w = right - left;
  const h = bottom - top;
  if (w < 2 || h < 2) return;
  const local = (outline: Point[]) =>
    outline.map((p) => ({ x: p.x - left, y: p.y - top }));
  const fill = (...outlines: Point[][]) => {
    const grid = new Uint8Array(w * h);
    for (const outline of outlines) fillPolygon(local(outline), w, h, grid);
    return grid;
  };
  const brows = fill(face.browA, face.browB);
  const eyes = fill(face.eyeA, face.eyeB);
  const outer = fill(face.lips);
  const inner = fill(face.innerLips);
  // The irises: round, as far as the lids show them.
  const irises = new Uint8Array(w * h);
  for (const iris of [face.irisA, face.irisB]) {
    const [middle, ...round] = iris;
    const radius =
      round.reduce(
        (sum, p) => sum + Math.hypot(p.x - middle.x, p.y - middle.y),
        0,
      ) / round.length;
    if (!(radius > 0)) continue;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x + left + 0.5 - middle.x;
        const dy = y + top + 0.5 - middle.y;
        if (dx * dx + dy * dy <= radius * radius && eyes[y * w + x]) {
          irises[y * w + x] = 1;
        }
      }
    }
  }
  // Teeth: bright and pale against the rest of the open mouth.
  let light = 0;
  if (parts.includes('teeth')) {
    const lights: number[] = [];
    for (let i = 0; i < inner.length; i++) {
      if (!inner[i]) continue;
      const at = ((top + Math.floor(i / w)) * width + left + (i % w)) * 4;
      lights.push(lightOf(pixels, at));
    }
    lights.sort((a, b) => a - b);
    light = lights.length ? lights[Math.floor(lights.length * 0.9)] : 0;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const at = (top + y) * width + left + x;
      let value = 0;
      for (const part of parts) {
        switch (part) {
          case 'eyebrows':
            if (brows[i]) value = 255;
            break;
          case 'sclera':
            if (eyes[i] && !irises[i]) value = 255;
            break;
          case 'iris':
            if (irises[i]) value = 255;
            break;
          case 'lips':
            if (outer[i] && !inner[i]) value = 255;
            break;
          case 'teeth':
            if (inner[i]) {
              value = Math.max(value, teethOf(pixels, at * 4, light));
            }
            break;
        }
      }
      if (value > out[at]) out[at] = value;
    }
  }
}

const lightOf = (pixels: Uint8ClampedArray, at: number) =>
  0.299 * pixels[at] + 0.587 * pixels[at + 1] + 0.114 * pixels[at + 2];

/** How surely a pixel inside the lips is a tooth (0–255): light for this mouth, and pale. */
function teethOf(pixels: Uint8ClampedArray, at: number, light: number): number {
  const r = pixels[at];
  const g = pixels[at + 1];
  const b = pixels[at + 2];
  const most = Math.max(r, g, b);
  if (most < 1) return 0;
  const pale = (most - Math.min(r, g, b)) / most;
  const lit = lightOf(pixels, at);
  const bright = Math.max(60, light);
  return Math.round(
    255 *
      smoothstep((lit - 0.5 * bright) / (0.25 * bright)) *
      (1 - smoothstep((pale - 0.3) / 0.2)),
  );
}
