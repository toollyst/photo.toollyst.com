import {
  type Affine,
  type Area,
  type AreaEdge,
  type AreaShape,
  applyAffine,
  areaName,
  changeLooks,
  invertAffine,
  isAreaKept,
  isOver,
  normalizeArea,
  shapeLooks,
} from '@photo/engine';
import { WHOLE } from '../mask/mask-pixels';
import { drawnArea } from './area-drawn';

/*
 * What a selection came to, kept with the document beside it
 * (`PhotoDocument.drawn`): the pixels of each piece of it that is told by
 * the picture (the sky, a thing, a color, strokes that find, an edge found
 * again), by the piece's name. A picture that is there is what is drawn, so
 * no model looks again and no stroke is found again: not opened again, on
 * another device, nor once it is cropped (it moves with the photo,
 * `reframe.ts`) and once a layer it looked at changed: what is selected
 * stays so, as in Photoshop. The selection's values stay as they are: once
 * one of a piece is another, so is its name, and it is drawn from its
 * values until it rests; asked for again, it is found in the photo as it is
 * then (`selectArea`). Saved selections, and
 * selections kept whole in others, find theirs the same way.
 *
 * A piece where a layer is (`layer`) goes with that layer, and isn't kept.
 */

/** A piece's pixels (kept ones, or those moved since), `of` it by name (`pieceName`). */
export type KeptPicture = {
  of: string;
  shape: AreaShape;
};

const alone = (shape: AreaShape): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** Whether where a layer is, is any part of it. */
const hasLayer = (area: Area): boolean =>
  area.parts.some(({ shape }) => {
    switch (shape.kind) {
      case 'layer':
        return true;
      case 'area':
      case 'moved':
        return hasLayer(shape.area);
      case 'calc':
        return hasLayer(shape.source) || hasLayer(shape.onto);
      default:
        return false;
    }
  });

/** An area without what was put in under it since: that is none of what it looks at. */
function asAsked(area: Area): Area {
  const bare = <T extends object>(value: T): T => {
    if (!('without' in value)) return value;
    const { without: _, ...rest } = value;
    return rest as T;
  };
  const shape = (each: AreaShape): AreaShape => {
    switch (each.kind) {
      case 'area':
      case 'moved':
        return { ...each, area: asAsked(each.area) };
      case 'calc':
        return {
          ...each,
          source: asAsked(each.source),
          onto: asAsked(each.onto),
        };
      default:
        return bare(each);
    }
  };
  const { decontaminate: _, ...rest } = area;
  return {
    ...rest,
    parts: area.parts.map((part) => ({ ...part, shape: shape(part.shape) })),
    ...(area.modify ? { modify: area.modify.map(bare) } : {}),
  };
}

/** A piece of a selection, and what its picture goes by. */
export type Piece = { area: Area; name: string };

/** What a selection is told by, taken apart: where each piece of it stands. */
type Pieces = {
  /** By part: a shape that looks at the picture, alone. */
  shapes: (Piece | null)[];
  /** The parts up to the last strokes that are found on those before them, and how many they are. */
  strokes: { piece: Piece; count: number } | null;
  /** All of it up to the hair found along its edge, and up to the last change that looks at the picture, and how many those are. */
  wholes: { piece: Piece; count: number }[];
};

const known = new WeakMap<Area, Pieces>();

const pieceOf = (area: Area): Piece | null => {
  const read = hasLayer(area) ? null : normalizeArea(asAsked(area));
  return read && !isAreaKept(read) ? { area, name: areaName(read) } : null;
};

function piecesIn(area: Area): Pieces {
  let found = known.get(area);
  if (found) return found;
  const { parts, modify = [], shown } = area;
  const from = {
    ...(shown ? { shown } : {}),
    feather: 0,
    invert: false,
  } as const;
  const over = parts.findLastIndex(
    ({ shape }) => shapeLooks(shape) && isOver(shape),
  );
  const strokes =
    over < 0 ? null : pieceOf({ ...from, parts: parts.slice(0, over + 1) });
  const last = modify.findLastIndex(changeLooks);
  // What an edge goes on from once hair was found along it is its own: a
  // model looked for that.
  const hair = modify.findLastIndex(({ kind }) => kind === 'hair');
  const wholes = [...new Set([hair, last])].flatMap((at) => {
    const piece =
      at < 0
        ? null
        : pieceOf({ ...from, parts, modify: modify.slice(0, at + 1) });
    return piece ? [{ piece, count: at + 1 }] : [];
  });
  found = {
    shapes: parts.map(({ shape }) =>
      shapeLooks(shape) && !isOver(shape) ? pieceOf(alone(shape)) : null,
    ),
    strokes: strokes && { piece: strokes, count: over + 1 },
    wholes,
  };
  known.set(area, found);
  return found;
}

/** The selections in the parts of one, in order. */
const inside = (area: Area): Area[] =>
  area.parts.flatMap(({ shape }) => {
    switch (shape.kind) {
      case 'area':
      case 'moved':
        return [shape.area];
      case 'calc':
        return [shape.source, shape.onto];
      default:
        return [];
    }
  });

/** Its own pieces, but for those of the selections in it. */
function ownOf(area: Area): Piece[] {
  const { shapes, strokes, wholes } = piecesIn(area);
  return [
    ...shapes.flatMap((piece) => piece ?? []),
    ...(strokes ? [strokes.piece] : []),
    ...wholes.map(({ piece }) => piece),
  ];
}

/** Every piece of a selection that has a picture of its own, those another is drawn from first. */
export function piecesOf(as: Area): Piece[] {
  const area = drawnArea(as);
  return area ? [...inside(area).flatMap(piecesOf), ...ownOf(area)] : [];
}

type Holding = {
  area?: Area;
  channels?: readonly { area: Area }[];
  drawn?: readonly KeptPicture[];
};

/** The selection and the saved ones. */
export const areasOf = ({ area, channels = [] }: Holding): Area[] => [
  ...(area ? [area] : []),
  ...channels.map((channel) => channel.area),
];

/** Whether something of what is selected was found, and its picture isn't kept yet: it is once the photo is at rest. */
export const lacksPicture = ({ area, drawn = [] }: Holding): boolean =>
  !!area &&
  piecesOf(area).some(({ name }) => !drawn.some(({ of }) => of === name));

/** The pictures of `all` (the first of a name) that what is selected or saved has a piece of. */
export function drawnOf(
  photo: Holding,
  all: readonly KeptPicture[] = photo.drawn ?? [],
): KeptPicture[] {
  if (!all.length) return [];
  const names = new Set(
    areasOf(photo)
      .flatMap(piecesOf)
      .map(({ name }) => name),
  );
  return all.filter(({ of }) => names.delete(of));
}

/**
 * The pictures of `was`'s pieces as those of `is`, the same selections once
 * the photo under them moved: each under the name its piece has now, moved
 * by `move`, but for one that is of a selection a move holds as it was.
 */
export function picturesMoved(
  was: Holding,
  is: Holding,
  move: (shape: AreaShape) => AreaShape,
): KeptPicture[] {
  const { drawn = [] } = was;
  if (!drawn.length) return [];
  const to = new Map<string, { name: string; stays: boolean } | null>();
  const follow = (a: Area, b: Area, stays: boolean) => {
    const [from, now] = [drawnArea(a), drawnArea(b)];
    if (!from || !now) return;
    const [own, next] = [ownOf(from), ownOf(now)];
    own.forEach(({ name }, index) => {
      const there = next[index]?.name;
      const known = to.get(name);
      // Of one that is in two places, one of which moved, neither is told.
      const isOther = known && (known.stays !== stays || known.name !== there);
      to.set(name, there && !isOther ? { name: there, stays } : null);
    });
    const [within, then] = [inside(from), inside(now)];
    within.forEach((each, index) => {
      const next = then[index];
      if (next) follow(each, next, stays || next === each);
    });
  };
  const [areas, now] = [areasOf(was), areasOf(is)];
  areas.forEach((area, index) => {
    // One set where it is as the photo moved: its picture is of before that.
    if (now[index] && now[index] !== area) follow(area, now[index], false);
  });
  return drawn.flatMap((picture) => {
    const next = to.get(picture.of);
    // Nothing was found, on what the photo showed then.
    if (picture.shape.kind === 'rect') return [];
    return next
      ? [
          {
            ...picture,
            of: next.name,
            shape: next.stays ? picture.shape : move(picture.shape),
          },
        ]
      : [];
  });
}

/** An edge with nothing done to it but its soft edge. */
const SOFT: AreaEdge = {
  kind: 'edge',
  specks: 0,
  even: 0,
  radius: 0,
  contrast: 0,
  move: 0,
  soft: true,
};

/** A selection with the pictures there are in place of what they are of; the very one when there are none. */
export function asKept(area: Area, drawn: readonly KeptPicture[] = []): Area {
  if (!drawn.length) return area;
  const pictureOf = (piece: Piece | null | undefined) =>
    piece && drawn.find(({ of }) => of === piece.name)?.shape;
  const { shapes, strokes, wholes } = piecesIn(area);
  const { parts, modify, ...rest } = area;
  const whole = wholes.findLast(({ piece }) => pictureOf(piece));
  const all = pictureOf(whole?.piece);
  if (whole && all) {
    const { shown: _, ...edge } = rest;
    const more = modify?.slice(whole.count) ?? [];
    // Softened as what an edge was found for is, not as a plain shape.
    if (!more.length && edge.feather && modify?.at(-1)?.kind === 'edge') {
      more.push(SOFT);
    }
    return {
      ...edge,
      parts: [{ op: 'add', shape: all }],
      ...(more.length ? { modify: more } : {}),
    };
  }
  const first = pictureOf(strokes?.piece);
  const start = strokes && first ? strokes.count : 0;
  let same = !first;
  const left = parts.slice(start).map((part, index) => {
    const picture = pictureOf(shapes[start + index]);
    if (!picture) return part;
    same = false;
    return { ...part, shape: picture };
  });
  if (same) return area;
  const { shown, ...edge } = rest;
  return {
    ...edge,
    ...(shown && !first ? { shown } : {}),
    parts: first ? [{ op: 'add', shape: first }, ...left] : left,
    ...(modify ? { modify } : {}),
  };
}

/** How far off the picture's edge a picture may end and be all of it. */
const NEAR = 1e-6;

/** Whether kept pixels, moved or not, are of all the picture there is now. */
export function covers(shape: AreaShape): boolean {
  if (shape.kind !== 'moved') return true;
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  const back = invertAffine(shape.matrix as Affine);
  return (
    !!back &&
    corners.every(([x, y]) =>
      applyAffine(back, x, y).every((n) => n > -NEAR && n < 1 + NEAR),
    )
  );
}

/** Of a picture that was turned, this share along its edge is found anew too: no faint line is left between. */
const SEAM = 0.0005;

/** Where pixels that were moved are of anything: the picture as it was then, where it lies now. */
function extentOf(shape: AreaShape): AreaShape {
  if (shape.kind !== 'moved') return { kind: 'rect', rect: WHOLE };
  const [a, b, c, d] = shape.matrix;
  const seam = (b || c) && (a || d) ? SEAM : 0;
  const side = 1 - 2 * seam;
  const rect = { x: seam, y: seam, width: side, height: side };
  return {
    kind: 'moved',
    area: alone({ kind: 'rect', rect }),
    matrix: shape.matrix,
  };
}

/**
 * What a piece is where the picture was not there yet (`covers`), and what
 * it was found as where it was: to be drawn as one. The strokes on its edge
 * are all of the picture there was.
 */
export function extended(piece: Area, was: AreaShape): Area {
  const { modify } = piece;
  const live: Area = modify
    ? {
        ...piece,
        modify: modify.map((change) => {
          if (change.kind !== 'edge') return change;
          const { strokes: _, ...edge } = change;
          return edge;
        }),
      }
    : piece;
  return {
    parts: [
      { op: 'add', shape: { kind: 'area', area: live } },
      { op: 'subtract', shape: extentOf(was) },
      { op: 'add', shape: was },
    ],
    feather: 0,
    invert: false,
  };
}

/** The pictures there are but of the edge itself: what an edge is worked out on, and its values with it. */
export function underEdge({ area, drawn = [] }: Holding): KeptPicture[] {
  const as = area && drawnArea(area);
  const own = as && as.modify?.findLast(changeLooks)?.kind === 'edge';
  const whole = own && piecesIn(as).wholes.at(-1)?.piece.name;
  return drawn.filter(({ of }) => of !== whole);
}
