import {
  type AreaPart,
  type AreaShape,
  type FormValues,
  nearGroups,
  type PixelBox,
  type Size,
  type Stroke,
} from '@photo/engine';
import type { Step } from '../document';
import { maskIn } from '../mask/mask-parts';
import { type Way, wayMeets, wayOf, waysTouch } from '../retouch/stroke-touch';
import { stepLayers } from '../step-layers';
import { maskValues } from './area';
import { areaBox } from './area-box';
import { strokeMargin } from './stroke-margin';

/*
 * The holes a fill or a patch covers, read from its mask, whatever kind it
 * is, and written back: what was there before any stroke (a selection
 * widened, a box, an older brush mask), the strokes painted over that in
 * their order, each with its margin (`stroke-margin.ts`), and the selection
 * all of it is kept inside of. What is taken back is a stroke that erases.
 */

export type HoleMask = {
  /** What was there before the strokes, kept as it is. */
  base: readonly AreaPart[];
  strokes: readonly Stroke[];
  /** Kept inside this, the margins too. */
  within: AreaShape | null;
};

const area = (parts: readonly AreaPart[]) => ({
  parts: [...parts],
  feather: 0,
  invert: false,
});

/** The strokes a list of parts ends with. */
function painted(
  parts: readonly AreaPart[],
): Pick<HoleMask, 'base' | 'strokes'> {
  const last = parts.at(-1);
  return last?.op === 'add' &&
    !last.off &&
    last.shape.kind === 'paint' &&
    last.shape.over
    ? { base: parts.slice(0, -1), strokes: last.shape.strokes }
    : { base: parts, strokes: [] };
}

/** A fill's or a patch's mask as its holes; null when it has none. */
export function holeMaskOf(
  props: Readonly<Record<string, unknown>>,
): HoleMask | null {
  const mask = maskIn(props);
  if (mask?.is !== 'parts') return null;
  const { parts, shown, feather, invert } = mask;
  if (shown || feather || invert) {
    // Turned round, or softened as a whole: one thing, painted over.
    const whole = { parts, ...(shown ? { shown } : {}), feather, invert };
    return {
      base: [{ op: 'add', shape: { kind: 'area', area: whole } }],
      strokes: [],
      within: null,
    };
  }
  // Strokes kept inside a selection: it cuts all that is before it.
  const last = parts.at(-1);
  if (last?.op === 'intersect' && !last.off) {
    const own = painted(parts.slice(0, -1));
    if (own.strokes.length) return { ...own, within: last.shape };
  }
  return { ...painted(parts), within: null };
}

/** The values that make those holes a fill's mask. */
export function holeValues({ base, strokes, within }: HoleMask): FormValues {
  const [only] = base;
  if (
    base.length === 1 &&
    !strokes.length &&
    !within &&
    only.op === 'add' &&
    !only.off &&
    only.shape.kind === 'area'
  ) {
    return maskValues({ kind: 'area', area: only.shape.area });
  }
  const parts: AreaPart[] = [
    ...base,
    ...(strokes.length
      ? [
          {
            op: 'add' as const,
            shape: {
              kind: 'paint' as const,
              strokes: [...strokes],
              over: true as const,
            },
          },
        ]
      : []),
  ];
  return maskValues({
    kind: 'area',
    area: within
      ? area([
          { op: 'add', shape: { kind: 'area', area: area(parts) } },
          { op: 'intersect', shape: within },
        ])
      : area(parts),
  });
}

/** A thing of a hole: a stroke by its place in the list, or what was there before them. */
export type Piece = { stroke: number | 'base'; box: PixelBox; way: Way | null };

/** Things that are filled together: the engine fills them as one. */
export type Hole = { pieces: readonly Piece[]; box: PixelBox };

export const unionBox = (boxes: readonly PixelBox[]): PixelBox => {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
};

/** How far from its way a kept stroke fills, in pixels: its brush and its margin. */
export function fillReach(stroke: Stroke, { width, height }: Size): number {
  const { size, margin } = strokeMargin(stroke);
  return ((size / 2 + margin) * Math.min(width, height)) / 100;
}

/** A kept stroke as a piece of a hole, all it fills. */
export function strokePiece(stroke: Stroke, at: number, frame: Size): Piece {
  const way = wayOf(stroke, fillReach(stroke, frame), frame);
  return { stroke: at, way, box: unionBox(way.runs.map(({ box }) => box)) };
}

/** Whether two things are on each other; of what was there before any stroke, only its box is known. */
export const piecesTouch = (a: Piece, b: Piece): boolean => {
  if (a.way && b.way) return waysTouch(a.way, b.way);
  const way = a.way ?? b.way;
  return way ? wayMeets(way, (a.way ? b : a).box) : true;
};

/** Pieces that touch put together, then those the engine fills as one (`nearGroups`), in the order they were made. */
export function holesFrom(pieces: readonly Piece[]): Hole[] {
  const groups: Piece[][] = [];
  for (const piece of pieces) {
    const on = groups.filter((group) =>
      group.some((each) => piecesTouch(each, piece)),
    );
    const joined = [...on.flat(), piece];
    for (const each of on) groups.splice(groups.indexOf(each), 1);
    groups.push(joined);
  }
  const made = groups.map((group) => ({
    pieces: group,
    box: unionBox(group.map(({ box }) => box)),
  }));
  const together = nearGroups(made.map(({ box }) => box));
  return [...new Set(together)]
    .map((key) => {
      const all = made.filter((_, i) => together[i] === key);
      return {
        pieces: all.flatMap((each) => each.pieces),
        box: unionBox(all.map(({ box }) => box)),
      };
    })
    .sort((a, b) => firstOf(a) - firstOf(b));
}

/** When the first of a hole was painted. */
const firstOf = ({ pieces }: Hole) =>
  Math.min(...pieces.map(({ stroke }) => (stroke === 'base' ? -1 : stroke)));

/** The pieces of a mask, its strokes that take back left out. */
export function piecesOf(mask: HoleMask, frame: Size): Piece[] {
  const { base, strokes } = mask;
  const box = base.length ? areaBox(area(base), frame) : null;
  return [
    ...(base.length && box !== null
      ? [
          {
            stroke: 'base' as const,
            way: null,
            box: {
              x: (box?.x ?? 0) * frame.width,
              y: (box?.y ?? 0) * frame.height,
              width: (box?.width ?? 1) * frame.width,
              height: (box?.height ?? 1) * frame.height,
            },
          },
        ]
      : []),
    ...strokes.flatMap((stroke, at) =>
      stroke.erase ? [] : [strokePiece(stroke, at, frame)],
    ),
  ];
}

const propsOf = (step: Step) => stepLayers(step)?.[0]?.props ?? {};

/** A step's holes as its mask says them; null when it has none. */
export const stepHoles = (step: Step): HoleMask | null =>
  holeMaskOf(propsOf(step));

const found = new WeakMap<Step, { frame: Size; holes: Hole[] }>();

/** The holes of a fill or a patch: each filled on its own by the model, all as one from the texture round them. */
export function holesOf(step: Step, frame: Size): Hole[] {
  const kept = found.get(step);
  if (kept?.frame.width === frame.width && kept.frame.height === frame.height) {
    return kept.holes;
  }
  const mask = stepHoles(step);
  const pieces = mask ? piecesOf(mask, frame) : [];
  const apart = propsOf(step).fill === 'model';
  const holes = !pieces.length
    ? []
    : apart
      ? holesFrom(pieces)
      : [{ pieces, box: unionBox(pieces.map(({ box }) => box)) }];
  found.set(step, { frame, holes });
  return holes;
}

/**
 * A mask without some of its holes, and those as a mask of their own: what
 * was taken back goes with what it was taken back from. `rest` is null when
 * nothing is left.
 */
export function splitHoles(
  mask: HoleMask,
  holes: readonly Hole[],
  frame: Size,
): { taken: HoleMask; rest: HoleMask | null } {
  const pieces = holes.flatMap((hole) => hole.pieces);
  const out = new Set(pieces.map(({ stroke }) => stroke));
  const left = piecesOf(mask, frame).filter(({ stroke }) => !out.has(stroke));
  const erases = (stroke: Stroke, at: number, on: readonly Piece[]) =>
    on.some((piece) => piecesTouch(strokePiece(stroke, at, frame), piece));
  const taken = mask.strokes.filter((stroke, at) =>
    stroke.erase ? erases(stroke, at, pieces) : out.has(at),
  );
  const rest = mask.strokes.filter((stroke, at) =>
    stroke.erase ? erases(stroke, at, left) : !out.has(at),
  );
  return {
    taken: { ...mask, base: out.has('base') ? mask.base : [], strokes: taken },
    rest: left.length
      ? { ...mask, base: out.has('base') ? [] : mask.base, strokes: rest }
      : null,
  };
}
