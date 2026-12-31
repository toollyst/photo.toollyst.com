import { type Polyline, polylineOf } from '../../core/path/path-walk';
import type { PathData } from '../../core/path/vector-path';
import { placementBox } from '../../core/place/geometry';
import type { Placement, Size } from '../../core/types';
import { isOnPath } from './layout';
import { inFrame, type WrapShape } from './wrap';

/*
 * Illustrator's area type and threaded text: wrapped text whose lines run
 * inside a shape of its own (`areaPath`, in its box) rather than its whole
 * box, and on into more boxes (`frames`) when the first is full. Each line
 * gets a slot: where it starts, how long it may be and how far down,
 * in one of the frames. Layers with Text wrap on above it (`wrapAround`)
 * take their part of each line away, so a line may go on beyond them, as
 * Illustrator flows it. Its own box may be inset and cut into rows and
 * columns with gutters between (Illustrator's Area Type Options), lines
 * flowing through them in order. Pure geometry; the plan lays the
 * letters in.
 */

/** A frame text runs in, as the plan sets its text: around (cx, cy), turned by `angle`. */
export type FlowFrame = {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angle: number;
};

/**
 * Where one line goes: in frame `frame`, from `x` for `width`, its top at
 * `top` (the frame's own units, its middle at 0, 0). Vertical type's are
 * columns, in the frame turned a quarter so they run as lines do: `x` is
 * down the frame and `top` in from its right edge (`-top` across).
 */
export type FlowSlot = {
  frame: number;
  x: number;
  top: number;
  width: number;
};

/**
 * Gives the next line's slot, `tall` tall and `gap` under the one before; for
 * one that `wants` a width, past those of its frame too short for it, when one
 * further down it is long enough. Null once the frames are full.
 */
export type FlowCursor = (
  tall: number,
  gap: number,
  wants?: number,
) => FlowSlot | null;

/** The most lines flowed text is laid out in. */
const MAX_SLOTS = 4000;

const pathOf = (value: unknown): PathData =>
  Array.isArray(value) ? (value as PathData) : [];

const framesOf = (value: unknown): Placement[] =>
  Array.isArray(value) ? (value as Placement[]) : [];

const count = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(MOST_CELLS, Math.max(1, Math.round(value)))
    : 1;
const share = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;

/** The most rows, or columns, a text's box is cut into. */
export const MOST_CELLS = 20;

/**
 * Whether a text's own box is inset, cut into rows or columns, or sets its
 * lines other than from the top by their ascent (not in a shape of its own).
 */
const hasAreaOptions = (props: Record<string, unknown>) =>
  pathOf(props.areaPath).length === 0 &&
  (count(props.areaColumns) > 1 ||
    count(props.areaRows) > 1 ||
    share(props.areaInset) > 0 ||
    (props.areaAlign !== undefined && props.areaAlign !== 'top') ||
    (props.areaBaseline !== undefined && props.areaBaseline !== 'ascent') ||
    share(props.areaBaselineMin) > 0);

/**
 * Whether text flows: wrapped in a box of its own, in a shape of its own,
 * in its box's rows and columns, on into more boxes, or around layers
 * that wrap it.
 */
export const isFlowed = (props: Record<string, unknown>) =>
  props.repeat !== true &&
  props.position === 'free' &&
  props.fit === 'wrap' &&
  !isOnPath(props) &&
  (pathOf(props.areaPath).length > 0 ||
    hasAreaOptions(props) ||
    framesOf(props.frames).length > 0 ||
    (Array.isArray(props.wrapAround) && props.wrapAround.length > 0));

/**
 * Whether flowing text goes on past its box's bottom, as wrapped text does
 * that doesn't flow: it has the one box, and only goes round layers. So what
 * goes round a layer put by it later never loses a letter.
 */
export const isEndless = (props: Record<string, unknown>) =>
  !pathOf(props.areaPath).length &&
  !framesOf(props.frames).length &&
  !hasAreaOptions(props);

/**
 * A text's own box as Illustrator's Area Type Options cut it: `areaInset`
 * in all round, then `areaRows` by `areaColumns` cells with `areaGutter`
 * between (both % of the text size `px`), in the order lines flow through
 * them: down each column first (`areaFlow` "columns"), or across each
 * row; vertical type's columns right to left. The box itself when it is
 * neither inset nor cut, or has a shape of its own.
 */
export function areaCells(
  box: FlowFrame,
  props: Record<string, unknown>,
  px: number,
): FlowFrame[] {
  if (!hasAreaOptions(props)) return [box];
  const columns = count(props.areaColumns);
  const rows = count(props.areaRows);
  const inset = Math.min(
    (share(props.areaInset) / 100) * px,
    box.width / 2,
    box.height / 2,
  );
  const width = box.width - inset * 2;
  const height = box.height - inset * 2;
  // A gutter never takes more than the cells leave.
  const across =
    columns > 1
      ? Math.min((share(props.areaGutter) / 100) * px, width / (columns - 1))
      : 0;
  const down =
    rows > 1
      ? Math.min((share(props.areaGutter) / 100) * px, height / (rows - 1))
      : 0;
  const cellWidth = (width - across * (columns - 1)) / columns;
  const cellHeight = (height - down * (rows - 1)) / rows;
  const [cos, sin] = [Math.cos(box.angle), Math.sin(box.angle)];
  const cell = (column: number, row: number): FlowFrame => {
    const x = -width / 2 + column * (cellWidth + across) + cellWidth / 2;
    const y = -height / 2 + row * (cellHeight + down) + cellHeight / 2;
    return {
      cx: box.cx + x * cos - y * sin,
      cy: box.cy + x * sin + y * cos,
      width: cellWidth,
      height: cellHeight,
      angle: box.angle,
    };
  };
  const vertical = props.orientation === 'vertical';
  const columnAt = (index: number) => (vertical ? columns - 1 - index : index);
  const cells: FlowFrame[] = [];
  if (props.areaFlow === 'rows') {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        cells.push(cell(columnAt(column), row));
      }
    }
  } else {
    for (let column = 0; column < columns; column++) {
      for (let row = 0; row < rows; row++) {
        cells.push(cell(columnAt(column), row));
      }
    }
  }
  return cells;
}

/**
 * The frames text flows through in `image`: its own box (in its rows and
 * columns, `areaCells`, at text size `px`), then the rest in order.
 */
export function flowFrames(
  props: Record<string, unknown>,
  image: Size,
  px: number,
): FlowFrame[] {
  return [
    ...areaCells(placementBox(props.placement as Placement, image), props, px),
    ...framesOf(props.frames).map((placement) =>
      placementBox(placement, image),
    ),
  ];
}

/**
 * Where a closed outline is crossed across, at height `y`: the stretches
 * inside it, left to right (even-odd, so a hole is outside).
 */
function insideAt(outlines: Polyline[], y: number): [number, number][] {
  const crossings: number[] = [];
  for (const { xs, ys } of outlines) {
    for (let i = 0; i < xs.length - 1; i++) {
      const [y0, y1] = [ys[i], ys[i + 1]];
      if (y0 === y1 || y < Math.min(y0, y1) || y >= Math.max(y0, y1)) continue;
      crossings.push(xs[i] + ((y - y0) / (y1 - y0)) * (xs[i + 1] - xs[i]));
    }
  }
  crossings.sort((a, b) => a - b);
  const stretches: [number, number][] = [];
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    stretches.push([crossings[i], crossings[i + 1]]);
  }
  return stretches;
}

/** Where two lists of stretches overlap. */
function overlap(a: [number, number][], b: [number, number][]) {
  const out: [number, number][] = [];
  for (const [a0, a1] of a) {
    for (const [b0, b1] of b) {
      const left = Math.max(a0, b0);
      const right = Math.min(a1, b1);
      if (right > left) out.push([left, right]);
    }
  }
  return out;
}

/**
 * The stretches inside `outlines` all the way down a line from `top` to
 * `bottom`, `pad` in from their ends, left to right.
 */
export function spansInside(
  outlines: Polyline[],
  top: number,
  bottom: number,
  pad = 0,
): [number, number][] {
  const nudge = (bottom - top) * 1e-3;
  const heights = [top + nudge, (top + bottom) / 2, bottom - nudge];
  let room = insideAt(outlines, heights[0]);
  for (const y of heights.slice(1)) room = overlap(room, insideAt(outlines, y));
  return room.flatMap(([left, right]): [number, number][] =>
    right - pad > left + pad ? [[left + pad, right - pad]] : [],
  );
}

/** The widest of `spansInside`; null when there is none. */
export function spanInside(
  outlines: Polyline[],
  top: number,
  bottom: number,
  pad = 0,
): [number, number] | null {
  let best: [number, number] | null = null;
  for (const span of spansInside(outlines, top, bottom, pad)) {
    if (!best || span[1] - span[0] > best[1] - best[0]) best = span;
  }
  return best;
}

/** Stretches joined where they meet or overlap, left to right. */
function merged(spans: [number, number][]): [number, number][] {
  const sorted = [...spans].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [left, right] of sorted) {
    const last = out[out.length - 1];
    if (last && left <= last[1]) last[1] = Math.max(last[1], right);
    else out.push([left, right]);
  }
  return out;
}

/**
 * Across which stretches `outlines` reach anywhere between heights `top`
 * and `bottom`: their edges within, and what they hold at either height.
 */
export function reachAcross(
  outlines: Polyline[],
  top: number,
  bottom: number,
): [number, number][] {
  const spans: [number, number][] = [];
  for (const { xs, ys } of outlines) {
    for (let i = 0; i < xs.length - 1; i++) {
      const [x0, y0, x1, y1] = [xs[i], ys[i], xs[i + 1], ys[i + 1]];
      if (Math.max(y0, y1) < top || Math.min(y0, y1) > bottom) continue;
      if (y0 === y1) {
        spans.push([Math.min(x0, x1), Math.max(x0, x1)]);
        continue;
      }
      const a = (top - y0) / (y1 - y0);
      const b = (bottom - y0) / (y1 - y0);
      const t0 = Math.max(0, Math.min(a, b));
      const t1 = Math.min(1, Math.max(a, b));
      const xa = x0 + t0 * (x1 - x0);
      const xb = x0 + t1 * (x1 - x0);
      spans.push([Math.min(xa, xb), Math.max(xa, xb)]);
    }
  }
  spans.push(...insideAt(outlines, top), ...insideAt(outlines, bottom));
  return merged(spans);
}

/** `spans` with `cut` taken out. */
function without(
  spans: [number, number][],
  cut: [number, number][],
): [number, number][] {
  let left = spans;
  for (const [c0, c1] of cut) {
    left = left.flatMap(([s0, s1]): [number, number][] => {
      if (c1 <= s0 || c0 >= s1) return [[s0, s1]];
      return [
        ...(c0 > s0 ? [[s0, c0] as [number, number]] : []),
        ...(c1 < s1 ? [[c1, s1] as [number, number]] : []),
      ];
    });
  }
  return left;
}

/**
 * What of a line from `top` to `bottom` the layers wrapping the text
 * leave: around them, `offset` off; or only inside them.
 */
function wrapped(
  spans: [number, number][],
  wraps: readonly WrapShape[],
  top: number,
  bottom: number,
): [number, number][] {
  let left = spans;
  for (const { lines, offset, invert } of wraps) {
    if (invert) {
      left = overlap(left, spansInside(lines, top, bottom, offset));
    } else {
      const cut = reachAcross(lines, top - offset, bottom + offset).map(
        ([c0, c1]): [number, number] => [c0 - offset, c1 + offset],
      );
      left = without(left, cut);
    }
  }
  return left;
}

/** A line in a frame's own units turned for vertical type: down it, and in from its right. */
const turned = (line: Polyline): Polyline => ({
  ...line,
  xs: line.ys,
  ys: line.xs.map((x) => -x),
});

/** Where lines flow, as `flowCursor` and `flowSlots` take it. */
export type FlowRoom = {
  /** In from the frames' edges. */
  pad: number;
  /** A part of a line shorter than this is passed over. */
  least: number;
  /** Columns, right to left, each down the frame. */
  vertical?: boolean;
  /** Lines go on past the last frame's bottom. */
  endless?: boolean;
  /**
   * More room (or less, below 0) above a frame's first line, `tall`
   * high: Illustrator's First Baseline.
   */
  lead?: (tall: number) => number;
};

/**
 * The slots lines flow into, one at a time, top to bottom in each frame
 * and frame after frame: each line `height` tall, `gap` below the one
 * before (none at a frame's top), `pad` in from the frame's edges; in the
 * first frame, inside `area` (0–1 of its box) when there is one; around
 * the layers wrapping the text (`wraps`, on the picture), a line in as
 * many parts as they leave, left to right (a gap starts a new line). A part
 * too short for `least` is passed over. Null once the frames are full.
 */
export function flowCursor(
  frames: readonly FlowFrame[],
  area: PathData,
  { pad, least, vertical = false, lead, endless = false }: FlowRoom,
  wraps: readonly WrapShape[] = [],
): FlowCursor {
  let index = -1;
  let width = 0;
  let height = 0;
  let outlines: Polyline[] | null = null;
  let around: WrapShape[] = [];
  let top = 0;
  let started = false;
  let given = 0;
  let pending: FlowSlot[] = [];
  const nextFrame = () => {
    index += 1;
    const frame = frames[index];
    if (!frame) return false;
    // Vertical type flows as lines do in the frame turned a quarter.
    width = vertical ? frame.height : frame.width;
    height = vertical ? frame.width : frame.height;
    outlines =
      index === 0 && area.length
        ? area.flatMap((subpath) => {
            const line = polylineOf({ ...subpath, closed: true }, (p) => ({
              x: (p.x - 0.5) * frame.width,
              y: (p.y - 0.5) * frame.height,
            }));
            return line ? [vertical ? turned(line) : line] : [];
          })
        : null;
    around = (wraps.length ? inFrame(wraps, frame) : []).map((shape) =>
      vertical ? { ...shape, lines: shape.lines.map(turned) } : shape,
    );
    top = -height / 2 + pad;
    started = false;
    return true;
  };
  let full = !nextFrame();
  const next = (tall: number, gap: number): FlowSlot | null => {
    if (full || !(tall > 0) || given >= MAX_SLOTS) return null;
    if (pending.length && !(gap > 0)) {
      given += 1;
      return pending.shift() ?? null;
    }
    pending = [];
    let space = Math.max(0, gap);
    for (;;) {
      const from = top + (started ? space : (lead?.(tall) ?? 0));
      // Under all it goes round a line has the whole frame, so it is given.
      const open =
        endless && index === frames.length - 1 && width - 2 * pad >= least;
      if (!open && from + tall > height / 2 - pad + 1e-6) {
        if (!nextFrame()) {
          full = true;
          return null;
        }
        continue;
      }
      space = 0;
      top = from + tall;
      started = true;
      const room = outlines
        ? around.length
          ? spansInside(outlines, from, from + tall, pad)
          : [spanInside(outlines, from, from + tall, pad)].filter(
              (span): span is [number, number] => span !== null,
            )
        : [[-width / 2 + pad, width / 2 - pad] as [number, number]];
      const spans = around.length
        ? wrapped(room, around, from, from + tall)
        : room;
      const slots = spans
        .filter(([left, right]) => right - left >= least)
        .map(([left, right]) => ({
          frame: index,
          x: left,
          top: from,
          width: right - left,
        }));
      if (!slots.length) continue;
      pending = slots.slice(1);
      given += 1;
      return slots[0];
    }
  };
  /** Whether a frame's lines may be longer further down it. */
  const uneven = () => around.length > 0 || outlines !== null;
  return (tall, gap, wants = 0) => {
    const first = next(tall, gap);
    if (!first || first.width >= wants || !uneven()) return first;
    if (wants > width - 2 * pad) return first;
    const back = {
      ...{ index, width, height, outlines, around, top, started, given },
      ...{ pending: [...pending], full },
    };
    for (;;) {
      const slot = next(tall, 0);
      if (slot?.frame === first.frame && slot.width >= wants) return slot;
      if (slot?.frame === first.frame) continue;
      ({ index, width, height, outlines, around, top, started, given } = back);
      ({ pending, full } = back);
      return first;
    }
  };
}

/**
 * The slots lines all `pitch` tall flow into (`flowCursor`), every one
 * there is room for.
 */
export function flowSlots(
  frames: readonly FlowFrame[],
  area: PathData,
  { pitch, ...room }: FlowRoom & { pitch: number },
  wraps: readonly WrapShape[] = [],
): FlowSlot[] {
  const slots: FlowSlot[] = [];
  const next = flowCursor(frames, area, room, wraps);
  for (let slot = next(pitch, 0); slot; slot = next(pitch, 0)) {
    slots.push(slot);
  }
  return slots;
}

/**
 * A point in frame `frame`'s own units in `first`'s (where the plan sets
 * the text: the text's own box), and how that frame is turned from it.
 */
export function inFirstFrame(
  frames: readonly FlowFrame[],
  frame: number,
  x: number,
  y: number,
  first: FlowFrame = frames[0],
): { x: number; y: number; turn: number } {
  const own = frames[frame];
  if (own === first) return { x, y, turn: 0 };
  // Onto the picture, then into the first frame's turned units.
  const px = own.cx + x * Math.cos(own.angle) - y * Math.sin(own.angle);
  const py = own.cy + x * Math.sin(own.angle) + y * Math.cos(own.angle);
  const dx = px - first.cx;
  const dy = py - first.cy;
  return {
    x: dx * Math.cos(first.angle) + dy * Math.sin(first.angle),
    y: -dx * Math.sin(first.angle) + dy * Math.cos(first.angle),
    turn: own.angle - first.angle,
  };
}
