import { LINE_SEPARATOR } from '../../core/text/line-breaks';
import { isComplex, KASHIDA_LETTER } from '../../core/text/scripts';
import { isFlowed } from './flow';
import { flowMeasures, isOnPath } from './layout';
import {
  type Measurer,
  type PlannedRow,
  planToImage,
  type TextPlan,
  warpPoint,
} from './plan';
import { fromRight, isRich, richText, styleMeasures, unitsOf } from './rich';

/*
 * Where each letter of a text stands in the picture: what a caret, a
 * selection and a press on the letters need. The plan the drawing follows
 * knows its rows by the letters shown; here they are found again in the
 * text, in order, with the spaces a line ended with and the breaks between.
 * Letters are counted as the document counts them (code points).
 */

type XY = [number, number];

/** Some of the text on one row: letters [from, to). */
export type LettersRow = {
  from: number;
  to: number;
  /** Not drawn: past its path's end, or its last box. */
  hidden: boolean;
};

export type TextLetters = {
  /** How many letters the text has. */
  length: number;
  rows: readonly LettersRow[];
  /** Size the letters are set at, in pixels of the picture. */
  px: number;
  /** The row a place in the text is on; at a line's break, the one it ends with `before`. */
  rowOf(index: number, before?: boolean): number;
  /** Whether a row is read from its right end. */
  fromRight(row: number): boolean;
  /** A place between two letters as a line down across them, its top first; null when it isn't drawn. */
  caret(index: number, before?: boolean): [XY, XY] | null;
  /** Letters [from, to) as the shapes they fill, row by row. */
  shapes(from: number, to: number): XY[][];
  /** The place in the text nearest a point of the picture. */
  at(x: number, y: number): { index: number; before: boolean };
  /** How far a point is from the rows of letters, in pixels; 0 on one. */
  off(x: number, y: number): number;
  /** The letter under a point; null when it is on none. */
  letterAt(x: number, y: number): number | null;
  /** The four corners of a letter, from its top left on; null when it isn't drawn. */
  letter(index: number): [XY, XY, XY, XY] | null;
  /** A letter's place on its line: where it starts, one pixel along it and one down, how wide and how big it is; null when it isn't drawn. */
  glyph(
    index: number,
  ): { at: XY; along: XY; down: XY; width: number; size: number } | null;
  /** A place along a row, `along` pixels from where its column starts, and down from its top. */
  onRow(row: number, along: number, down?: number): XY | null;
  /** The same way along the row `by` rows on, from `goal` along it. */
  across(
    index: number,
    by: number,
    before?: boolean,
    goal?: number,
  ): { index: number; before: boolean; goal: number };
};

type Row = LettersRow & {
  row: PlannedRow;
  /** How far along it each of its letters starts, and where the last ends. */
  edges(): Float64Array;
  /** How far along it each of its letters ends: where the next starts, but where letters run from the right. */
  ends(): Float64Array;
  /** Some of it runs from the right: its letters don't stand in the order they are read. */
  turned: boolean;
  /** Each letter's size, a share of the row's. */
  sizes(): Float32Array;
};

/** What a text shows of its letters: capitals when it is set in them. */
const shownOf = (char: string, capitals: boolean) =>
  capitals ? Array.from(char.toUpperCase()) : [char];

/** What ends a line: a paragraph's break, or a new line in it. */
const isBreak = (char: string) => char === '\n' || char === LINE_SEPARATOR;
const isSpace = (char: string) => /\s/.test(char);

/** Which letters of the text each row shows, by the letters it shows. */
function matched(
  rows: readonly PlannedRow[],
  letters: readonly string[],
  shown: (index: number) => readonly string[],
  onPath: boolean,
): { from: number; owners: number[] }[] {
  const starts = [0];
  if (!onPath) {
    letters.forEach((char, index) => {
      if (char === '\n') starts.push(index + 1);
    });
  }
  let paragraph = 0;
  let at = 0;
  /** How much of a letter shown as several is matched. */
  let part = 0;
  return rows.map((row) => {
    if (row.first) {
      at = starts[paragraph] ?? letters.length;
      part = 0;
      paragraph += 1;
    }
    let from = row.first ? at : -1;
    const owners: number[] = [];
    for (const { text, hyphen } of row.parts) {
      if (hyphen) continue;
      for (const char of Array.from(text)) {
        // What a join is drawn longer by is part of the letter before.
        if (
          char === KASHIDA_LETTER &&
          at < letters.length &&
          letters[at] !== char
        ) {
          owners.push(owners[owners.length - 1] ?? at);
          continue;
        }
        while (
          at < letters.length &&
          !part &&
          shown(at)[0] !== char &&
          isSpace(letters[at]) &&
          !(onPath && letters[at] === '\n')
        ) {
          at += 1;
        }
        const own = Math.min(at, letters.length - 1);
        if (from < 0) from = own;
        owners.push(own);
        part += 1;
        if (part >= shown(own).length) {
          part = 0;
          at += 1;
        }
      }
    }
    return { from: from < 0 ? at : from, owners };
  });
}

/** Stands in for the letters of a text that shows none: nothing wide, and no space. */
const NO_LETTER = '\u200b';

/** A text's values as they are laid out for its letters: one with none to show has a line all the same. */
export function withLetters(
  props: Record<string, unknown>,
): Record<string, unknown> {
  const text = String(props.text ?? '');
  return text.trim() ? props : { ...props, text: `${text}${NO_LETTER}` };
}

/** The letters of a text whose `plan` (that of `withLetters`) was laid out with `measure`. */
export function lettersOf(
  props: Record<string, unknown>,
  plan: TextPlan,
  measure: Measurer,
): TextLetters {
  const own = withLetters(props);
  const text = String(own.text);
  const onPath = isOnPath(own);
  const rich = isRich(own) || isFlowed(own) ? richText(own) : null;
  const styled =
    rich &&
    styleMeasures(
      rich,
      // Along the path, as one line: across, whatever its direction.
      onPath ? { ...own, orientation: 'horizontal' } : own,
      plan.px,
      measure,
      measure.styled,
    );
  const plain = onPath
    ? measure(plan.px)
    : flowMeasures(measure(plan.px), own as never, plan.px);
  const measuresOf = (style: number | undefined) =>
    styled ? styled(style ?? 0) : plain;
  const letters = Array.from(text);
  const length = Array.from(String(props.text ?? '')).length;
  const styles = plan.styles;
  const capitals =
    props.uppercase === true ||
    (styles?.some((style) => style.props.uppercase === true) ?? false);
  const runs = Array.isArray(props.runs)
    ? (props.runs as { start: number; end: number; uppercase?: boolean }[])
    : [];
  const capitalAt = (index: number) =>
    runs.find((run) => run.start <= index && index < run.end)?.uppercase ??
    props.uppercase === true;
  const shown = (index: number) =>
    capitals ? shownOf(letters[index], capitalAt(index)) : [letters[index]];
  const found = matched(plan.rows, letters, shown, onPath);

  const rows: Row[] = plan.rows.map((row, r) => {
    const { from, owners } = found[r];
    const next = found[r + 1]?.from ?? length;
    const to = Math.max(from, next);
    const turned = row.parts.some(fromRight);
    let edges: Float64Array | null = null;
    let ends: Float64Array | null = null;
    let sizes: Float32Array | null = null;
    const work = () => {
      const count = to - from;
      const own = new Float64Array(count + 1).fill(Number.NaN);
      const tall = new Float32Array(count + 1).fill(1);
      const last = new Float64Array(count).fill(Number.NaN);
      let end = 0;
      let k = 0;
      let way = 1;
      let style: number | undefined;
      for (const piece of row.parts) {
        if (piece.starts !== undefined) end = piece.starts;
        const chars = Array.from(piece.text);
        const measures = measuresOf(piece.s);
        style = piece.s;
        const size = (styles?.[piece.s ?? -1]?.px ?? plan.px) / plan.px;
        if (!piece.hyphen && (isComplex(piece.text) || fromRight(piece))) {
          const units = unitsOf(
            piece,
            (text) => measures.measureText(text).width,
          );
          const whole = units[units.length - 1]?.to ?? 0;
          const spread = whole > 0 ? piece.width / whole : 0;
          const back = fromRight(piece);
          const put = (along: number) =>
            piece.at + (back ? piece.width - along * spread : along * spread);
          for (const { letters: many, from: a, to: b } of units) {
            for (let i = 0; i < many; i++) {
              const letter = owners[k++] - from;
              if (Number.isNaN(own[letter])) {
                // A mark on a letter is where its letter ends.
                own[letter] = put(i ? b : a);
                tall[letter] = size;
              }
              last[letter] = put(b);
            }
          }
          end = put(whole);
          way = back ? -1 : 1;
          continue;
        }
        const whole = piece.hyphen
          ? 0
          : chars.length > 1
            ? measures.measureText(piece.text).width
            : 0;
        let prefix = '';
        chars.forEach((char, i) => {
          if (piece.hyphen) return;
          const along =
            i === 0
              ? 0
              : whole > 0
                ? (measures.measureText(prefix).width / whole) *
                    (piece.width - chars.length * (piece.tracking ?? 0)) +
                  i * (piece.tracking ?? 0)
                : 0;
          prefix += char;
          const letter = owners[k++] - from;
          if (Number.isNaN(own[letter])) {
            own[letter] = piece.at + along;
            tall[letter] = size;
          }
        });
        if (!piece.hyphen) {
          end = piece.at + piece.width;
          way = 1;
        }
      }
      // The spaces a line ended with hang past it, as wide as they are.
      const space = measuresOf(style).measureText(' ').width;
      for (let i = 0; i < count; i++) {
        if (!Number.isNaN(own[i])) continue;
        own[i] = end;
        tall[i] = i ? tall[i - 1] : 1;
        if (!isBreak(letters[from + i])) end += space * way;
      }
      own[count] = end;
      for (let i = 0; i < count; i++) {
        if (Number.isNaN(last[i])) last[i] = own[i + 1];
      }
      ends = last;
      tall[count] = count ? tall[count - 1] : 1;
      edges = own;
      sizes = tall;
    };
    return {
      from,
      to,
      hidden: row.hidden === true,
      row,
      edges: () => {
        if (!edges) work();
        return edges as unknown as Float64Array;
      },
      ends: () => {
        if (!ends) work();
        return ends as unknown as Float64Array;
      },
      turned,
      sizes: () => {
        if (!sizes) work();
        return sizes as unknown as Float32Array;
      },
    };
  });
  const bend = warpPoint(plan);
  const place = planToImage(plan, props);
  /** A place along a row, and down from its line, in the picture. */
  const put = ({ x, y, m }: PlannedRow, along: number, down: number): XY => {
    const px = x + m[0] * along + m[2] * down;
    const py = y + m[1] * along + m[3] * down;
    return bend ? place(...bend(px, py)) : place(px, py);
  };

  const rowOf = (index: number, before = false) => {
    let low = 0;
    let high = rows.length - 1;
    // The last row that starts at it or before.
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (rows[middle].from <= index) low = middle;
      else high = middle - 1;
    }
    return before && low > 0 && rows[low].from === index && !rows[low].row.first
      ? low - 1
      : low;
  };
  /** Where a row's letters are seen from: a letter's top and bottom at its own size. */
  const reach = ({ row }: Row, size: number): [number, number] => [
    -row.up * size,
    row.down * size,
  ];

  const caret: TextLetters['caret'] = (index, before) => {
    const own = rows[rowOf(index, before)];
    if (!own || own.hidden) return null;
    const i = Math.max(0, Math.min(own.to - own.from, index - own.from));
    const along = own.edges()[i];
    // As tall as the letter before it, which what is typed goes on as.
    const most = Math.max(...own.sizes());
    const size = own.sizes()[Math.max(0, i - 1)] / most;
    const [up, down] = reach(own, size);
    return [put(own.row, along, up), put(own.row, along, down)];
  };

  /** Where a letter of a row reaches along it, its left first. */
  const spanOf = (own: Row, i: number): [number, number] => {
    const [a, b] = [own.edges()[i], own.ends()[i]];
    return a <= b ? [a, b] : [b, a];
  };
  /** Where letters [a, b) of a row reach along it: one stretch, or several where some run from the right. */
  const stretches = (own: Row, a: number, b: number): [number, number][] => {
    if (!own.turned) return [[own.edges()[a], own.edges()[b]]];
    const spans = Array.from({ length: b - a }, (_, i) => spanOf(own, a + i))
      .filter(([left, right]) => right > left)
      .sort(([x], [y]) => x - y);
    const out: [number, number][] = [];
    for (const [left, right] of spans) {
      const before = out[out.length - 1];
      if (before && left - before[1] < 0.01) {
        before[1] = Math.max(before[1], right);
      } else out.push([left, right]);
    }
    return out;
  };

  const shapes: TextLetters['shapes'] = (from, to) => {
    const out: XY[][] = [];
    for (let r = rowOf(from); r < rows.length && rows[r].from < to; r++) {
      const own = rows[r];
      if (own.hidden) continue;
      const a = Math.max(from, own.from);
      const b = Math.min(to, own.to);
      if (b < a) continue;
      const found = stretches(own, a - own.from, b - own.from);
      // A line's break taken with it shows as a little room after it.
      if (b > a && isBreak(letters[b - 1])) {
        const room = (own.row.up + own.row.down) * 0.25;
        const end = own.edges()[b - own.from];
        if (own.turned) found.push([end - room, end]);
        else found[0][1] += room;
      }
      for (let [start, end] of found) {
        if (!(end > start)) {
          if (end === start) continue;
          [start, end] = [end, start];
        }
        const { up, down } = own.row;
        const steps = bend ? Math.max(1, Math.min(48, b - a)) : 1;
        const top: XY[] = [];
        const bottom: XY[] = [];
        for (let i = 0; i <= steps; i++) {
          const along = start + ((end - start) * i) / steps;
          top.push(put(own.row, along, -up));
          bottom.push(put(own.row, along, down));
        }
        out.push([...top, ...bottom.reverse()]);
      }
    }
    return out;
  };

  const letter: TextLetters['letter'] = (index) => {
    if (index < 0 || index >= length) return null;
    const own = rows[rowOf(index)];
    if (!own || own.hidden) return null;
    const [left, right] = spanOf(own, index - own.from);
    if (!(right > left)) return null;
    const { up, down } = own.row;
    return [
      put(own.row, left, -up),
      put(own.row, right, -up),
      put(own.row, right, down),
      put(own.row, left, down),
    ];
  };

  /** How far a point is from a segment, and how far along it is nearest. */
  const near = ([x, y]: XY, [ax, ay]: XY, [bx, by]: XY) => {
    const dx = bx - ax;
    const dy = by - ay;
    const long = dx * dx + dy * dy;
    const t = long
      ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / long))
      : 0;
    return { far: Math.hypot(x - ax - t * dx, y - ay - t * dy), t };
  };

  const glyph: TextLetters['glyph'] = (index) => {
    if (index < 0 || index >= length) return null;
    const own = rows[rowOf(index)];
    if (!own || own.hidden) return null;
    const i = index - own.from;
    const [left, right] = spanOf(own, i);
    const at = put(own.row, left, 0);
    return {
      at,
      along: minus(put(own.row, left + 1, 0), at),
      down: minus(put(own.row, left, 1), at),
      width: right - left,
      size: plan.px * own.sizes()[i],
    };
  };

  /** The row nearest a point, and how far along it: over its middle line, bent as it is. */
  const nearest = (x: number, y: number) => {
    let best: { r: number; along: number; far: number; off: number } | null =
      null;
    rows.forEach((own, r) => {
      if (own.hidden) return;
      const { up, down } = own.row;
      const edges = own.edges();
      const first = own.turned ? Math.min(...edges, ...own.ends()) : 0;
      const last = own.turned
        ? Math.max(...edges, ...own.ends())
        : edges[edges.length - 1];
      const total = last - first;
      const middle = (down - up) / 2;
      const steps = bend ? 24 : 1;
      const half = Math.hypot(
        ...minus(put(own.row, 0, down), put(own.row, 0, middle)),
      );
      let from = put(own.row, first, middle);
      for (let i = 1; i <= steps; i++) {
        const to = put(own.row, first + (total * i) / steps, middle);
        const { far, t } = near([x, y], from, to);
        // On its letters is on it, however far its middle.
        const off = Math.max(0, far - half);
        const weighed = off + far * 1e-3;
        if (!best || weighed < best.far) {
          const along = first + (total * (i - 1 + t)) / steps;
          best = { r, along, far: weighed, off };
        }
        from = to;
      }
    });
    return best as { r: number; along: number; off: number } | null;
  };

  /** The place in a row nearest so far along it, never past its break. */
  const placeAlong = (r: number, along: number) => {
    const own = rows[r];
    const edges = own.edges();
    const broken = own.to > own.from && isBreak(letters[own.to - 1]);
    const last = own.to - own.from - (broken ? 1 : 0);
    let best = 0;
    if (own.turned) {
      // The letter it is on or nearest to, and the side of it nearer.
      let far = Number.POSITIVE_INFINITY;
      for (let i = 0; i < last; i++) {
        const [left, right] = spanOf(own, i);
        const off = Math.max(left - along, along - right, 0);
        if (right <= left || off >= far) continue;
        far = off;
        const starts = Math.abs(along - own.edges()[i]);
        best = starts <= Math.abs(along - own.ends()[i]) ? i : i + 1;
      }
    }
    for (let i = own.turned ? last + 1 : 1; i <= last; i++) {
      if (Math.abs(edges[i] - along) < Math.abs(edges[best] - along)) best = i;
    }
    const index = own.from + best;
    return { index, before: best > 0 && index === own.to && !broken };
  };

  return {
    length,
    rows,
    px: plan.px,
    rowOf,
    fromRight(row) {
      const own = rows[row];
      if (!own?.turned) return false;
      const edges = own.edges();
      return edges[0] > edges[edges.length - 1];
    },
    caret,
    shapes,
    letter,
    glyph,
    onRow(row, along, down = 0) {
      const own = rows[row];
      return own && !own.hidden
        ? put(own.row, along - own.row.lead, down - own.row.up)
        : null;
    },
    at(x, y) {
      const found = nearest(x, y);
      return found
        ? placeAlong(found.r, found.along)
        : { index: length, before: false };
    },
    off: (x, y) => nearest(x, y)?.off ?? Number.POSITIVE_INFINITY,
    letterAt(x, y) {
      const found = nearest(x, y);
      if (!found) return null;
      const own = rows[found.r];
      for (let i = 0; i < own.to - own.from; i++) {
        const [left, right] = spanOf(own, i);
        if (found.along < left || found.along > right) continue;
        const shape = letter(own.from + i);
        if (shape && inside(shape, x, y)) return own.from + i;
      }
      return null;
    },
    across(index, by, before, goal) {
      const r = rowOf(index, before);
      const own = rows[r];
      if (!own) return { index, before: false, goal: goal ?? 0 };
      const along =
        goal ?? own.row.lead + own.edges()[Math.max(0, index - own.from)];
      let to = r + by;
      if (to < 0) return { index: 0, before: false, goal: along };
      if (to >= rows.length)
        return { index: length, before: false, goal: along };
      const step = Math.sign(by) || 1;
      while (rows[to]?.hidden) to += step;
      if (!rows[to]) return { index, before: !!before, goal: along };
      return { ...placeAlong(to, along - rows[to].row.lead), goal: along };
    },
  };
}

const minus = ([ax, ay]: XY, [bx, by]: XY): XY => [ax - bx, ay - by];

/** Whether a point is in a shape of straight sides. */
function inside(shape: readonly XY[], x: number, y: number) {
  let within = false;
  shape.forEach(([ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
      within = !within;
    }
  });
  return within;
}
