import { LINEAR_OF_BYTE, luminanceOf, rgbOfHex } from '../color/color-space';
import { arcCubics } from '../path/arcs';
import type { PathData, PathPoint } from '../path/vector-path';
import {
  axisTicks,
  fixedAxis,
  formatGraphNumber,
  type GraphAxis,
  type GraphTable,
  graphColors,
  niceAxis,
  stepDecimals,
} from './graph-data';
import type { Stand } from './graph-design';

/*
 * A graph laid out in its box (Illustrator's nine graph types): what it
 * draws as outlines with their paint (`items`, bottom first) and the
 * words it writes (`labels`), in pixels of the box from its top-left
 * corner. Pure: the canvas, SVG and PDF all draw this one layout, and the
 * tests read it. Words are placed by where they hang from (their
 * alignment), so they sit the same whatever font measures them; room for
 * them is kept by an estimate of their width.
 */

export const GRAPH_TYPES = [
  'column',
  'stacked-column',
  'bar',
  'stacked-bar',
  'line',
  'area',
  'scatter',
  'pie',
  'radar',
] as const;

export type GraphType = (typeof GRAPH_TYPES)[number];

export type GraphOptions = {
  type: GraphType;
  /** The series' colors, as `graphColors` reads them (hex colors, any separators). */
  colors: string;
  /** Where the series are named: beside the graph, or each at its line's end (`ends`; beside it where it has none). */
  legend: 'none' | 'right' | 'left' | 'top' | 'bottom' | 'ends';
  /** Write the categories' names (and the pies' names). */
  labels: boolean;
  /** Write each value at its column, point or wedge (a pie's as a percentage). */
  values: boolean;
  /** Written before and after the numbers on the value axis and the values. */
  prefix: string;
  suffix: string;
  /** 1,200 for 1200. */
  thousands: boolean;
  /** The value axis: calculated, or `min` to `max` in `divisions` steps. */
  axis: { auto: boolean; min: number; max: number; divisions: number };
  /** Lines across the plot at each mark of the value axis (rings on a radar). */
  grid: boolean;
  /** A column's width in its share of the cluster, and the cluster's in its slot (%). */
  columnWidth: number;
  clusterWidth: number;
  /** Lines' width, in pixels. */
  lineWidth: number;
  /** Dots at the data points of lines and radars. */
  markers: boolean;
  /** Lines between the data points of lines and radars. */
  connect: boolean;
  /** A pie's wedges: as given, largest first, or in the first pie's order. */
  sort: 'none' | 'all' | 'first';
  /** A pie's series names written in its wedges, in place of a legend. */
  wedgeNames: boolean;
  /** The words' size, in pixels. */
  fontPx: number;
  textColor: string;
  gridColor: string;
  background: string;
  /** An outline around columns, areas and wedges ('transparent': none), `outlineWidth` pixels. */
  outline: string;
  outlineWidth: number;
};

export type GraphStroke = {
  color: string;
  width: number;
  join?: 'round' | 'miter';
  cap?: 'round';
};

export type GraphItem = {
  /** In pixels of the box, from its top-left corner. */
  path: PathData;
  fill?: string;
  stroke?: GraphStroke;
  role:
    | 'background'
    | 'grid'
    | 'axis'
    | 'column'
    | 'line'
    | 'area'
    | 'marker'
    | 'wedge'
    | 'swatch';
  /** The series it draws, and the row (category, or pie). */
  series?: number;
  row?: number;
  /** A column: where it stands, for a picture in its place. */
  stand?: Stand;
};

export type GraphLabel = {
  text: string;
  x: number;
  y: number;
  px: number;
  /** Where it hangs from (x, y): its start, middle or end; its top, middle or bottom. */
  align: 'left' | 'center' | 'right';
  valign: 'top' | 'middle' | 'bottom';
  role: 'tick' | 'category' | 'value' | 'legend' | 'wedge';
  /** Its own color, where it sits on a column or wedge; the text color when left out. */
  color?: string;
};

export type GraphLayout = {
  items: GraphItem[];
  labels: GraphLabel[];
  /** Where the data is drawn (the pies' or radar's square for those). */
  plot: { x: number; y: number; width: number; height: number };
  /** The value axis; null for pies. */
  axis: GraphAxis | null;
};

type Box = { x: number; y: number; width: number; height: number };

/** Letters as wide as they are tall: Hangul, kana, Chinese. */
const WIDE =
  /[\u1100-\u11ff\u2e80-\ud7ff\uf900-\ufaff\uff00-\uff60\u{20000}-\u{3ffff}]/u;

/** About how wide `text` is at `px`: room is kept by it, never drawn by it. */
export function estimateWidth(text: string, px: number) {
  let ems = 0;
  for (const letter of text) ems += WIDE.test(letter) ? 0.95 : 0.58;
  return ems * px;
}

/** The widest of `texts` at `px`; a loop, so any number of them. */
function widestOf(texts: Iterable<string>, px: number) {
  let most = 0;
  for (const text of texts) most = Math.max(most, estimateWidth(text, px));
  return most;
}

/* Paths */

export function rectPath(x: number, y: number, w: number, h: number): PathData {
  const left = Math.min(x, x + w);
  const top = Math.min(y, y + h);
  const right = Math.max(x, x + w);
  const bottom = Math.max(y, y + h);
  return [
    {
      closed: true,
      points: [
        { x: left, y: top },
        { x: right, y: top },
        { x: right, y: bottom },
        { x: left, y: bottom },
      ],
    },
  ];
}

const linePath = (
  points: readonly { x: number; y: number }[],
  closed = false,
): PathData => [{ closed, points: points.map(({ x, y }) => ({ x, y })) }];

/** An arc's points from angle a0 to a1 (radians, y down: clockwise), with their handles. */
function arcPoints(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
): PathPoint[] {
  const points: PathPoint[] = [
    { x: cx + r * Math.cos(a0), y: cy + r * Math.sin(a0) },
  ];
  for (const [c1x, c1y, c2x, c2y, x, y] of arcCubics(
    cx,
    cy,
    r,
    r,
    a0,
    a1 - a0,
  )) {
    points[points.length - 1].out = { x: c1x, y: c1y };
    points.push({ x, y, in: { x: c2x, y: c2y } });
  }
  return points;
}

/** A pie's wedge from angle a0 to a1; a whole turn is a circle. */
export function wedgePath(
  cx: number,
  cy: number,
  r: number,
  a0: number,
  a1: number,
): PathData {
  const points = arcPoints(cx, cy, r, a0, a1);
  if (a1 - a0 >= Math.PI * 2 - 1e-9) {
    // The last point is the first again: close on it.
    const last = points.pop() as PathPoint;
    points[0].in = last.in;
    return [{ closed: true, points }];
  }
  return [{ closed: true, points: [{ x: cx, y: cy }, ...points] }];
}

const dot = (x: number, y: number, size: number) =>
  wedgePath(x, y, size / 2, 0, Math.PI * 2);

const clampTo = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/* Layout */

/** What every layout shares: the words' sizes, lines, the series' colors. */
function setup(table: GraphTable, options: GraphOptions, box: Box) {
  const px = Math.max(1, options.fontPx);
  const pad = px * 0.5;
  const hair = Math.max(1, px * 0.06);
  const outline =
    options.outline !== 'transparent' && options.outlineWidth > 0
      ? { color: options.outline, width: options.outlineWidth }
      : undefined;
  const number = (value: number, decimals?: number) =>
    `${options.prefix}${formatGraphNumber(value, decimals, options.thousands)}${options.suffix}`;
  /** A series' value, written with the places typed in it. */
  const value = (v: number, series: number) =>
    number(v, table.decimals?.[series]);
  /** The text color, or white or black where it would not read on `fill`. */
  const on = (fill: string) => readableOn(fill, options.textColor);
  return { table, options, box, px, pad, hair, outline, number, value, on };
}

/** WCAG's contrast ratio of two `#rrggbb` colors. */
function contrast(a: string, b: string) {
  const light = (hex: string) =>
    luminanceOf(rgbOfHex(hex).map((byte) => LINEAR_OF_BYTE[byte]));
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/**
 * The color for words on `fill`: `text` when it reads there (3:1), else
 * white or black, whichever reads better.
 */
export function readableOn(fill: string, text: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(fill) || !/^#[0-9a-f]{6}$/i.test(text)) {
    return text;
  }
  if (contrast(fill, text) >= 3) return text;
  return contrast(fill, '#ffffff') >= contrast(fill, '#000000')
    ? '#ffffff'
    : '#000000';
}

/** `color`, as far toward `text` as it takes to read (3:1) on `fill`. */
function towardReading(fill: string, color: string, text: string): string {
  if (![fill, color, text].every((hex) => /^#[0-9a-f]{6}$/i.test(hex))) {
    return color;
  }
  const [from, to] = [rgbOfHex(color), rgbOfHex(text)];
  for (let by = 0; by <= 1; by += 0.05) {
    const mixed = from.map((byte, i) => byte + (to[i] - byte) * by);
    const hex = `#${mixed.map((byte) => Math.round(byte).toString(16).padStart(2, '0')).join('')}`;
    if (contrast(fill, hex) >= 3) return hex;
  }
  return readableOn(fill, text);
}

type Setup = ReturnType<typeof setup>;

/**
 * Lays the legend out in `box` (beside, above or below the graph) and
 * gives the room left for the graph.
 */
function legend(
  s: Setup,
  names: string[],
  colors: string[],
  items: GraphItem[],
  labels: GraphLabel[],
): Box {
  const { box, px, pad, options } = s;
  if (options.legend === 'none' || !names.length) return box;
  const swatch = px * 0.8;
  const gap = px * 0.4;
  const line = px * 1.5;
  const widths = names.map((name) => swatch + gap + estimateWidth(name, px));
  const place = (x: number, y: number, i: number) => {
    items.push({
      path: rectPath(x, y - swatch / 2, swatch, swatch),
      fill: colors[i],
      role: 'swatch',
      series: i,
    });
    labels.push({
      text: names[i],
      x: x + swatch + gap,
      y,
      px,
      align: 'left',
      valign: 'middle',
      role: 'legend',
    });
  };
  if (['left', 'right', 'ends'].includes(options.legend)) {
    const width = Math.min(box.width / 2, Math.max(...widths) + pad);
    const top = box.y + Math.max(0, (box.height - names.length * line) / 2);
    const x =
      options.legend === 'left' ? box.x : box.x + box.width - width + pad;
    names.forEach((_, i) => {
      place(x, top + line * (i + 0.5), i);
    });
    return {
      x: options.legend === 'left' ? box.x + width + pad : box.x,
      y: box.y,
      width: Math.max(1, box.width - width - pad),
      height: box.height,
    };
  }
  // In rows across the top or bottom, each row centered.
  const rows: number[][] = [[]];
  let used = 0;
  widths.forEach((width, i) => {
    const row = rows[rows.length - 1];
    if (row.length && used + width > box.width) {
      rows.push([i]);
      used = width + pad * 2;
    } else {
      row.push(i);
      used += width + pad * 2;
    }
  });
  const height = Math.min(box.height / 2, rows.length * line);
  const top = options.legend === 'top' ? box.y : box.y + box.height - height;
  rows.forEach((row, r) => {
    const total =
      row.reduce((sum, i) => sum + widths[i], 0) + pad * 2 * (row.length - 1);
    let x = box.x + (box.width - total) / 2;
    for (const i of row) {
      place(x, top + line * (r + 0.5), i);
      x += widths[i] + pad * 2;
    }
  });
  return {
    x: box.x,
    y: options.legend === 'top' ? box.y + height + pad : box.y,
    width: box.width,
    height: Math.max(1, box.height - height - pad),
  };
}

/** The least and the most of `values`; 0 and 1 of none. */
function rangeOf(values: readonly number[]): [number, number] {
  if (!values.length) return [0, 1];
  let [low, high] = [Infinity, -Infinity];
  for (const value of values) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  return [low, high];
}

/** The value axis over `low`–`high`: as set by hand, or calculated. */
function valueAxis(
  s: Setup,
  low: number,
  high: number,
  zero = true,
): GraphAxis {
  const { axis } = s.options;
  const lo = Number.isFinite(low) ? low : 0;
  const hi = Number.isFinite(high) ? high : 1;
  return (
    (axis.auto ? null : fixedAxis(axis.min, axis.max, axis.divisions)) ??
    niceAxis(lo, hi, axis.divisions, zero)
  );
}

/** The marks of an axis with their words. */
function ticksOf(s: Setup, axis: GraphAxis) {
  const decimals = stepDecimals(axis.step);
  return axisTicks(axis).map((value) => ({
    value,
    text: s.number(value, decimals),
  }));
}

const isValue = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** Every n-th category's name, so names wider than their room don't run together. */
function thinned(s: Setup, room: number) {
  const widest = widestOf(s.table.labels, s.px);
  return Math.max(1, Math.ceil((widest + s.pad) / Math.max(1, room)));
}

/** Columns, lines and areas: categories across, values up. */
function upright(s: Setup, out: GraphLayout) {
  const { table, options, px, pad, hair, outline } = s;
  const { type } = options;
  const n = table.labels.length;
  const count = table.series.length;
  const colors = graphColors(options.colors, count);
  const ends =
    options.legend === 'ends' && (type === 'line' || type === 'area');
  const area = ends
    ? s.box
    : legend(s, table.series, colors, out.items, out.labels);
  let low = Infinity;
  let high = -Infinity;
  const running: number[][] = [];
  table.values.forEach((row) => {
    if (type === 'stacked-column') {
      let up = 0;
      let down = 0;
      for (const value of row) {
        if (!isValue(value)) continue;
        if (value >= 0) up += value;
        else down += value;
      }
      low = Math.min(low, down);
      high = Math.max(high, up);
    } else if (type === 'area') {
      let sum = 0;
      running.push(
        row.map((value) => {
          sum += isValue(value) ? value : 0;
          low = Math.min(low, sum);
          high = Math.max(high, sum);
          return sum;
        }),
      );
    } else {
      for (const value of row) {
        if (!isValue(value)) continue;
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    }
  });
  const axis = valueAxis(s, low, high);
  const ticks = ticksOf(s, axis);
  const tick = px * 0.3;
  const tickWidth = widestOf(
    ticks.map((t) => t.text),
    px,
  );
  const lastName = table.labels[n - 1] ?? '';
  const left = area.x + tickWidth + tick + pad * 0.6;
  const beyond = ends ? widestOf(table.series, px) + pad * 1.2 : 0;
  const right =
    area.x +
    area.width -
    Math.max(
      pad,
      type === 'area' && options.labels ? estimateWidth(lastName, px) / 2 : 0,
      // No more than half of the room for their names.
      Math.min(beyond, area.width / 2),
    );
  const top = area.y + (options.values ? px * 1.4 : px * 0.6);
  const bottom = area.y + area.height - (options.labels ? px * 1.6 : pad);
  const plot = {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
  out.plot = plot;
  out.axis = axis;
  const span = axis.max - axis.min || 1;
  const yOf = (value: number) =>
    plot.y +
    plot.height -
    ((clampTo(value, axis.min, axis.max) - axis.min) / span) * plot.height;
  const per = plot.height / span;
  const base = yOf(clampTo(0, axis.min, axis.max));
  const end = plot.y + plot.height;
  // Grid and the value axis's words.
  for (const { value, text } of ticks) {
    const y = yOf(value);
    if (options.grid && value !== axis.min) {
      out.items.push({
        path: linePath([
          { x: plot.x, y },
          { x: plot.x + plot.width, y },
        ]),
        stroke: { color: options.gridColor, width: hair },
        role: 'grid',
      });
    }
    out.items.push({
      path: linePath([
        { x: plot.x - tick, y },
        { x: plot.x, y },
      ]),
      stroke: { color: options.textColor, width: hair },
      role: 'axis',
    });
    out.labels.push({
      text,
      x: plot.x - tick - pad * 0.4,
      y,
      px,
      align: 'right',
      valign: 'middle',
      role: 'tick',
    });
  }
  // Where each category sits across.
  const slot = plot.width / Math.max(1, n);
  const across =
    type === 'area' && n > 1
      ? (i: number) => plot.x + (plot.width * i) / (n - 1)
      : (i: number) => plot.x + slot * (i + 0.5);
  const room = type === 'area' && n > 1 ? plot.width / (n - 1) : slot;
  if (options.labels) {
    const every = thinned(s, room);
    table.labels.forEach((label, i) => {
      if (!label || i % every) return;
      out.labels.push({
        text: label,
        x: across(i),
        y: end + pad * 0.6,
        px,
        align: 'center',
        valign: 'top',
        role: 'category',
      });
    });
  }
  const value = (v: number, series: number) => s.value(v, series);
  const valueLabel = (
    text: string,
    x: number,
    y: number,
    valign: GraphLabel['valign'],
    on?: string,
    size = px,
  ) => {
    if (options.values && size > 0) {
      out.labels.push({
        text,
        x,
        y,
        px: size,
        align: 'center',
        valign,
        ...(on ? { color: s.on(on) } : {}),
        role: 'value',
      });
    }
  };
  if (type === 'column' || type === 'stacked-column') {
    const cluster = (slot * clampTo(options.clusterWidth, 1, 100)) / 100;
    const share = clampTo(options.columnWidth, 1, 100) / 100;
    // Values as wide as their columns stand, or the size that fits there.
    const written = options.values
      ? widestOf(
          table.values.flatMap((row) =>
            row.map((v, series) => (isValue(v) ? value(v, series) : '')),
          ),
          px,
        )
      : 0;
    const apart =
      type === 'column' ? (count > 1 ? cluster / count : slot) : slot;
    const size = fitting(written, apart, px);
    table.values.forEach((row, i) => {
      const start = plot.x + slot * i + (slot - cluster) / 2;
      if (type === 'column') {
        const each = cluster / Math.max(1, count);
        const width = each * share;
        row.forEach((v, series) => {
          if (!isValue(v)) return;
          const x = start + series * each + (each - width) / 2;
          const y = yOf(v);
          out.items.push({
            path: rectPath(x, base, width, y - base),
            fill: colors[series],
            stroke: outline,
            role: 'column',
            series,
            row: i,
            stand: { way: 'up', base, tip: y, from: x, size: width, per },
          });
          valueLabel(
            value(v, series),
            x + width / 2,
            v >= 0 ? y - px * 0.2 : y + px * 0.2,
            v >= 0 ? 'bottom' : 'top',
            undefined,
            size,
          );
        });
        return;
      }
      const width = cluster * share;
      const x = start + (cluster - width) / 2;
      let up = 0;
      let down = 0;
      row.forEach((v, series) => {
        if (!isValue(v) || v === 0) return;
        const from = v >= 0 ? up : down;
        const to = from + v;
        if (v >= 0) up = to;
        else down = to;
        const y0 = yOf(from);
        const y1 = yOf(to);
        out.items.push({
          path: rectPath(x, y0, width, y1 - y0),
          fill: colors[series],
          stroke: outline,
          role: 'column',
          series,
          row: i,
          stand: { way: 'up', base: y0, tip: y1, from: x, size: width, per },
        });
        valueLabel(
          value(v, series),
          x + width / 2,
          (y0 + y1) / 2,
          'middle',
          colors[series],
          // Not where its block is lower than its letters.
          Math.abs(y1 - y0) >= size ? size : 0,
        );
      });
    });
  } else if (type === 'area') {
    for (let series = 0; series < count; series++) {
      const upper = running.map((sums, i) => ({
        x: across(i),
        y: yOf(sums[series]),
      }));
      const lower = running.map((sums, i) => ({
        x: across(i),
        y: series ? yOf(sums[series - 1]) : base,
      }));
      if (!upper.length) continue;
      if (upper.length === 1) {
        // One category: a band the width of its slot.
        const half = slot * 0.4;
        upper.unshift({ x: upper[0].x - half, y: upper[0].y });
        upper[1] = { x: upper[1].x + half, y: upper[1].y };
        lower.unshift({ x: lower[0].x - half, y: lower[0].y });
        lower[1] = { x: lower[1].x + half, y: lower[1].y };
      }
      out.items.push({
        path: linePath([...upper, ...lower.reverse()], true),
        fill: colors[series],
        stroke: outline,
        role: 'area',
        series,
      });
    }
    const every = options.values
      ? Math.ceil((widestValue(s) * 1.5 + pad) / Math.max(1, room))
      : 1;
    running.forEach((sums, i) => {
      if (i % every) return;
      table.values[i].forEach((v, series) => {
        if (!isValue(v)) return;
        const y0 = series ? yOf(sums[series - 1]) : base;
        const y1 = yOf(sums[series]);
        const text = value(v, series);
        // At an edge, inside the area it is written on.
        const half = estimateWidth(text, px) / 2 + pad * 0.4;
        valueLabel(
          text,
          n > 1
            ? clampTo(across(i), plot.x + half, plot.x + plot.width - half)
            : across(i),
          (y0 + y1) / 2,
          'middle',
          colors[series],
          Math.abs(y1 - y0) >= px ? px : 0,
        );
      });
    });
    if (ends) {
      const last = running[n - 1] ?? [];
      nameEnds(
        s,
        out,
        colors,
        last.map((sum, series) => ({
          x: plot.x + plot.width,
          y: (yOf(sum) + (series ? yOf(last[series - 1]) : base)) / 2,
        })),
      );
    }
  } else {
    const points = table.series.map((_, series) =>
      table.values.map((row, i) =>
        isValue(row[series]) ? { x: across(i), y: yOf(row[series]) } : null,
      ),
    );
    lines(s, out, colors, (series) => points[series], {
      markers: options.markers && slot >= markerSize(s) * 1.4,
    });
    if (options.values) {
      const every = Math.ceil((widestValue(s) + pad) / Math.max(1, slot));
      valuesByLines(s, out, points, every);
    }
    if (ends) {
      nameEnds(
        s,
        out,
        colors,
        points.map(
          (line) => line.filter((point) => point !== null).at(-1) ?? null,
        ),
      );
    }
  }
  // The axes over what they hold.
  out.items.push(
    {
      path: linePath([
        { x: plot.x, y: plot.y },
        { x: plot.x, y: end },
      ]),
      stroke: { color: options.textColor, width: hair },
      role: 'axis',
    },
    {
      path: linePath([
        { x: plot.x, y: base },
        { x: plot.x + plot.width, y: base },
      ]),
      stroke: { color: options.textColor, width: hair },
      role: 'axis',
    },
  );
}

/** The size words `wide` at `px` take to fit in `room`; 0 when they would be too small to read. */
function fitting(wide: number, room: number, px: number) {
  const by = wide ? room / wide : 1;
  return by >= 1 ? px : by >= 0.6 ? px * by : 0;
}

/** The widest of the values as they are written. */
function widestValue(s: Setup) {
  let most = 0;
  for (const row of s.table.values) {
    row.forEach((v, series) => {
      if (isValue(v)) {
        most = Math.max(most, estimateWidth(s.value(v, series), s.px));
      }
    });
  }
  return most;
}

type Point = { x: number; y: number };

const meets = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);

/** Where a word's letters are: no lower or higher than they reach. */
function lettersOf(label: GraphLabel): Box {
  const { text, x, y, px, align, valign } = label;
  const width = estimateWidth(text, px);
  const high = px * 0.75;
  return {
    x: x - (align === 'left' ? 0 : align === 'right' ? width : width / 2),
    y: y - (valign === 'top' ? 0 : valign === 'bottom' ? px : px / 2) + px / 8,
    width,
    height: high,
  };
}

/** How much of a segment runs through a box, in pixels. */
function through(a: Point, b: Point, box: Box): number {
  let [t0, t1] = [0, 1];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  for (const [p, q] of [
    [-dx, a.x - box.x],
    [dx, box.x + box.width - a.x],
    [-dy, a.y - box.y],
    [dy, box.y + box.height - a.y],
  ]) {
    if (p === 0) {
      if (q < 0) return 0;
    } else if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
  }
  return t1 > t0 ? (t1 - t0) * Math.hypot(dx, dy) : 0;
}

/**
 * The lines' values, each over its point or under it, wherever less runs
 * through it: the lines there, and the values already written.
 */
function valuesByLines(
  s: Setup,
  out: GraphLayout,
  points: (Point | null)[][],
  every: number,
) {
  const { table, px, pad } = s;
  const dots = markerSize(s) / 2;
  const off = dots + px * 0.15;
  table.values.forEach((row, i) => {
    if (i % every) return;
    const written: Box[] = [];
    // From the top down, so of two close values the upper goes over.
    const order = row
      .map((_, series) => series)
      .filter((series) => points[series][i])
      .sort((a, b) => (points[a][i]?.y ?? 0) - (points[b][i]?.y ?? 0));
    for (const series of order) {
      const at = points[series][i];
      const v = row[series];
      if (!at || !isValue(v)) continue;
      const text = s.value(v, series);
      const width = estimateWidth(text, px);
      const boxOf = (over: boolean): Box => ({
        x: at.x - width / 2,
        y: over ? at.y - off - px : at.y + off,
        width,
        height: px,
      });
      const cost = (box: Box) => {
        let sum = 0;
        for (const line of points) {
          for (const k of [i - 1, i]) {
            const [a, b] = [line[k], line[k + 1]];
            if (a && b) sum += through(a, b, box);
          }
          const other = line[i];
          if (
            other &&
            other !== at &&
            other.y > box.y - off &&
            other.y < box.y + box.height + off
          ) {
            sum += px * 3;
          }
        }
        for (const each of written) {
          const high =
            Math.min(box.y + box.height, each.y + each.height) -
            Math.max(box.y, each.y);
          if (high > 0) sum += high * 4;
        }
        const { y, height } = out.plot;
        return sum + (box.y + box.height > y + height ? px * 4 : 0);
      };
      const over = cost(boxOf(true)) <= cost(boxOf(false)) + pad * 0.2;
      // No room over or under: left out, not written over another.
      if (written.some((each) => meets(each, boxOf(over)))) continue;
      written.push(boxOf(over));
      out.labels.push({
        text,
        x: at.x,
        y: over ? at.y - off : at.y + off,
        px,
        align: 'center',
        valign: over ? 'bottom' : 'top',
        role: 'value',
      });
    }
  });
}

/** Each series' name where its line ends, in its color, none over another. */
function nameEnds(
  s: Setup,
  out: GraphLayout,
  colors: string[],
  ends: (Point | null)[],
) {
  const { px, pad, options, table } = s;
  const line = px * 1.15;
  const { y, height } = out.plot;
  const names = ends
    .flatMap((end, series) => (end ? [{ ...end, series }] : []))
    .sort((a, b) => a.y - b.y);
  // Down from the top, then up from the foot: apart, and as near as they go.
  names.forEach((name, i) => {
    if (i) name.y = Math.max(name.y, names[i - 1].y + line);
  });
  for (let i = names.length - 1; i >= 0; i--) {
    const most = i + 1 < names.length ? names[i + 1].y - line : y + height;
    names[i].y = Math.min(names[i].y, most);
  }
  const back = options.background;
  for (const { series, y } of names) {
    out.labels.push({
      text: table.series[series],
      x: out.plot.x + out.plot.width + pad * 1.2,
      y,
      px,
      align: 'left',
      valign: 'middle',
      role: 'legend',
      color:
        back === 'transparent'
          ? colors[series]
          : towardReading(back, colors[series], options.textColor),
    });
  }
}

const markerSize = (s: Setup) =>
  Math.max(s.options.lineWidth * 2.5, s.px * 0.45);

/**
 * Each series' line through its points (broken where one is missing)
 * and the dots that mark them.
 */
function lines(
  s: Setup,
  out: GraphLayout,
  colors: string[],
  pointsOf: (series: number) => (Point | null)[],
  {
    closed = false,
    count = s.table.series.length,
    connect = s.options.connect,
    markers = s.options.markers,
  }: {
    closed?: boolean;
    count?: number;
    connect?: boolean;
    markers?: boolean;
  } = {},
) {
  const size = markerSize(s);
  for (let series = 0; series < count; series++) {
    const points = pointsOf(series);
    if (connect) {
      const runs: { x: number; y: number }[][] = [[]];
      for (const point of points) {
        if (point) runs[runs.length - 1].push(point);
        else if (runs[runs.length - 1].length) runs.push([]);
      }
      const path: PathData = closed
        ? linePath(
            points.filter((p) => p !== null),
            true,
          )
        : runs.filter((run) => run.length > 1).flatMap((run) => linePath(run));
      if (path.length && path[0].points.length > 1) {
        out.items.push({
          path,
          stroke: {
            color: colors[series],
            width: Math.max(0.5, s.options.lineWidth),
            join: 'round',
            cap: 'round',
          },
          role: 'line',
          series,
        });
      }
    }
    if (!markers) continue;
    points.forEach((point, row) => {
      if (!point) return;
      out.items.push({
        path: dot(point.x, point.y, size),
        fill: colors[series],
        role: 'marker',
        series,
        row,
      });
    });
  }
}

/** Bars: categories down, values across. */
function sideways(s: Setup, out: GraphLayout) {
  const { table, options, px, pad, hair, outline } = s;
  const n = table.labels.length;
  const count = table.series.length;
  const colors = graphColors(options.colors, count);
  const area = legend(s, table.series, colors, out.items, out.labels);
  const stacked = options.type === 'stacked-bar';
  let low = Infinity;
  let high = -Infinity;
  for (const row of table.values) {
    let up = 0;
    let down = 0;
    for (const value of row) {
      if (!isValue(value)) continue;
      if (stacked) {
        if (value >= 0) up += value;
        else down += value;
      } else {
        low = Math.min(low, value);
        high = Math.max(high, value);
      }
    }
    if (stacked) {
      low = Math.min(low, down);
      high = Math.max(high, up);
    }
  }
  const axis = valueAxis(s, low, high);
  const ticks = ticksOf(s, axis);
  const tick = px * 0.3;
  const names = options.labels ? widestOf(table.labels, px) : 0;
  const values = options.values && !stacked ? widestValue(s) : 0;
  const lastTick = estimateWidth(ticks[ticks.length - 1]?.text ?? '', px) / 2;
  const left = area.x + (names ? names + pad : pad);
  const right = area.x + area.width - Math.max(pad, lastTick, values + pad);
  const top = area.y + pad * 0.5;
  const bottom = area.y + area.height - (tick + px * 1.4);
  const plot = {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
  out.plot = plot;
  out.axis = axis;
  const span = axis.max - axis.min || 1;
  const xOf = (value: number) =>
    plot.x +
    ((clampTo(value, axis.min, axis.max) - axis.min) / span) * plot.width;
  const per = plot.width / span;
  const base = xOf(clampTo(0, axis.min, axis.max));
  const end = plot.y + plot.height;
  for (const { value, text } of ticks) {
    const x = xOf(value);
    if (options.grid && value !== axis.min) {
      out.items.push({
        path: linePath([
          { x, y: plot.y },
          { x, y: end },
        ]),
        stroke: { color: options.gridColor, width: hair },
        role: 'grid',
      });
    }
    out.items.push({
      path: linePath([
        { x, y: end },
        { x, y: end + tick },
      ]),
      stroke: { color: options.textColor, width: hair },
      role: 'axis',
    });
    out.labels.push({
      text,
      x,
      y: end + tick + pad * 0.3,
      px,
      align: 'center',
      valign: 'top',
      role: 'tick',
    });
  }
  const slot = plot.height / Math.max(1, n);
  if (options.labels) {
    const every = Math.max(1, Math.ceil((px * 1.2) / Math.max(1, slot)));
    table.labels.forEach((label, i) => {
      if (!label || i % every) return;
      out.labels.push({
        text: label,
        x: plot.x - pad * 0.6,
        y: plot.y + slot * (i + 0.5),
        px,
        align: 'right',
        valign: 'middle',
        role: 'category',
      });
    });
  }
  const cluster = (slot * clampTo(options.clusterWidth, 1, 100)) / 100;
  const share = clampTo(options.columnWidth, 1, 100) / 100;
  table.values.forEach((row, i) => {
    const start = plot.y + slot * i + (slot - cluster) / 2;
    if (!stacked) {
      const each = cluster / Math.max(1, count);
      const height = each * share;
      const size = fitting(px, count > 1 ? each : slot, px);
      row.forEach((v, series) => {
        if (!isValue(v)) return;
        const y = start + series * each + (each - height) / 2;
        const x = xOf(v);
        out.items.push({
          path: rectPath(base, y, x - base, height),
          fill: colors[series],
          stroke: outline,
          role: 'column',
          series,
          row: i,
          stand: { way: 'across', base, tip: x, from: y, size: height, per },
        });
        if (options.values && size) {
          out.labels.push({
            text: s.value(v, series),
            x: v >= 0 ? x + px * 0.3 : x - px * 0.3,
            y: y + height / 2,
            px: size,
            align: v >= 0 ? 'left' : 'right',
            valign: 'middle',
            role: 'value',
          });
        }
      });
      return;
    }
    const height = cluster * share;
    const y = start + (cluster - height) / 2;
    let up = 0;
    let down = 0;
    row.forEach((v, series) => {
      if (!isValue(v) || v === 0) return;
      const from = v >= 0 ? up : down;
      const to = from + v;
      if (v >= 0) up = to;
      else down = to;
      const x0 = xOf(from);
      const x1 = xOf(to);
      out.items.push({
        path: rectPath(x0, y, x1 - x0, height),
        fill: colors[series],
        stroke: outline,
        role: 'column',
        series,
        row: i,
        stand: { way: 'across', base: x0, tip: x1, from: y, size: height, per },
      });
      const text = s.value(v, series);
      const size = Math.min(
        fitting(px, slot, px),
        fitting(estimateWidth(text, px) + pad * 0.4, Math.abs(x1 - x0), px),
      );
      if (options.values && size) {
        out.labels.push({
          text,
          x: (x0 + x1) / 2,
          y: y + height / 2,
          px: size,
          align: 'center',
          valign: 'middle',
          role: 'value',
          color: s.on(colors[series]),
        });
      }
    });
  });
  out.items.push(
    {
      path: linePath([
        { x: base, y: plot.y },
        { x: base, y: end },
      ]),
      stroke: { color: options.textColor, width: hair },
      role: 'axis',
    },
    {
      path: linePath([
        { x: plot.x, y: end },
        { x: plot.x + plot.width, y: end },
      ]),
      stroke: { color: options.textColor, width: hair },
      role: 'axis',
    },
  );
}

/**
 * Scatter: each series two columns, x then y, a dot at each row's
 * point; both axes from the data (the value axis as set, when set).
 */
function scatter(s: Setup, out: GraphLayout) {
  const { table, options, px, pad, hair } = s;
  const pairs = table.series.length >= 2;
  const count = pairs
    ? Math.floor(table.series.length / 2)
    : table.series.length;
  const names = Array.from({ length: count }, (_, i) =>
    pairs ? table.series[i * 2] : table.series[i],
  );
  const colors = graphColors(options.colors, count);
  const area = legend(s, names, colors, out.items, out.labels);
  const pointOf = (row: (number | null)[], i: number, series: number) => {
    const x = pairs ? row[series * 2] : i + 1;
    const y = pairs ? row[series * 2 + 1] : row[series];
    return isValue(x) && isValue(y) ? { x, y } : null;
  };
  const points = Array.from({ length: count }, (_, series) =>
    table.values.map((row, i) => pointOf(row, i, series)),
  );
  const all = points.flat().filter((p) => p !== null);
  const [x0, x1] = rangeOf(all.map((p) => p.x));
  const [y0, y1] = rangeOf(all.map((p) => p.y));
  const xAxis = niceAxis(x0, x1, options.axis.divisions, false);
  const yAxis = valueAxis(s, y0, y1, false);
  const xTicks = ticksOf(
    {
      ...s,
      number: (v, d) => formatGraphNumber(v, d, options.thousands),
    },
    xAxis,
  );
  const yTicks = ticksOf(s, yAxis);
  const tick = px * 0.3;
  const tickWidth = widestOf(
    yTicks.map((t) => t.text),
    px,
  );
  const lastX = estimateWidth(xTicks[xTicks.length - 1]?.text ?? '', px) / 2;
  const plot = {
    x: area.x + tickWidth + tick + pad * 0.6,
    y: area.y + (options.values ? px * 1.4 : px * 0.6),
    width: 1,
    height: 1,
  };
  plot.width = Math.max(1, area.x + area.width - Math.max(pad, lastX) - plot.x);
  plot.height = Math.max(1, area.y + area.height - (tick + px * 1.4) - plot.y);
  out.plot = plot;
  out.axis = yAxis;
  const xOf = (v: number) =>
    plot.x +
    ((clampTo(v, xAxis.min, xAxis.max) - xAxis.min) /
      (xAxis.max - xAxis.min || 1)) *
      plot.width;
  const yOf = (v: number) =>
    plot.y +
    plot.height -
    ((clampTo(v, yAxis.min, yAxis.max) - yAxis.min) /
      (yAxis.max - yAxis.min || 1)) *
      plot.height;
  const end = plot.y + plot.height;
  for (const { value, text } of yTicks) {
    const y = yOf(value);
    if (options.grid && value !== yAxis.min) {
      out.items.push({
        path: linePath([
          { x: plot.x, y },
          { x: plot.x + plot.width, y },
        ]),
        stroke: { color: options.gridColor, width: hair },
        role: 'grid',
      });
    }
    out.labels.push({
      text,
      x: plot.x - tick - pad * 0.4,
      y,
      px,
      align: 'right',
      valign: 'middle',
      role: 'tick',
    });
  }
  for (const { value, text } of xTicks) {
    const x = xOf(value);
    if (options.grid && value !== xAxis.min) {
      out.items.push({
        path: linePath([
          { x, y: plot.y },
          { x, y: end },
        ]),
        stroke: { color: options.gridColor, width: hair },
        role: 'grid',
      });
    }
    out.labels.push({
      text,
      x,
      y: end + tick + pad * 0.3,
      px,
      align: 'center',
      valign: 'top',
      role: 'tick',
    });
  }
  lines(
    s,
    out,
    colors,
    (series) =>
      points[series].map((p) => (p ? { x: xOf(p.x), y: yOf(p.y) } : null)),
    { count, connect: false, markers: true },
  );
  if (options.values) {
    points.forEach((list) => {
      list.forEach((p) => {
        if (!p) return;
        out.labels.push({
          text: s.number(p.y),
          x: xOf(p.x),
          y: yOf(p.y) - markerSize(s) / 2 - px * 0.15,
          px,
          align: 'center',
          valign: 'bottom',
          role: 'value',
        });
      });
    });
  }
  out.items.push({
    path: linePath([
      { x: plot.x, y: plot.y },
      { x: plot.x, y: end },
      { x: plot.x + plot.width, y: end },
    ]),
    stroke: { color: options.textColor, width: hair },
    role: 'axis',
  });
}

/** Pies: a pie per row, a wedge per series, from the top clockwise. */
function pies(s: Setup, out: GraphLayout) {
  const { table, options, px, pad, outline } = s;
  const count = table.series.length;
  const colors = graphColors(options.colors, count);
  const area = options.wedgeNames
    ? s.box
    : legend(s, table.series, colors, out.items, out.labels);
  const rows = table.values
    .map((row, i) => ({ row, i }))
    .filter(({ row }) => row.some((v) => isValue(v) && v > 0));
  out.plot = area;
  out.axis = null;
  if (!rows.length) return;
  const named = options.labels && rows.some(({ i }) => table.labels[i]);
  const under = named ? px * 1.6 : 0;
  /** A share too thin to write in: written beside the pie. */
  const thin = (share: number, r: number) =>
    share < 0.5 && 2 * r * 0.62 * Math.sin(share * Math.PI) < px * 1.15;
  // As many across as makes the pies biggest.
  let best = { across: 1, down: rows.length, r: 0 };
  for (let across = 1; across <= rows.length; across++) {
    const down = Math.ceil(rows.length / across);
    const r =
      Math.min(area.width / across, area.height / down - under) / 2 - pad * 0.5;
    if (r > best.r) best = { across, down, r };
  }
  // Smaller where a share is written beside it.
  const beside =
    (options.values || options.wedgeNames) &&
    rows.some(({ row }) => {
      const total = row.reduce<number>(
        (sum, v) => sum + (isValue(v) && v > 0 ? v : 0),
        0,
      );
      return row.some((v) => isValue(v) && v > 0 && thin(v / total, best.r));
    });
  const r = Math.max(1, best.r - (beside ? px * 1.4 : 0));
  const cellW = area.width / best.across;
  const cellH = area.height / best.down;
  const firstOrder = (() => {
    const first = rows[0].row;
    return first
      .map((v, series) => ({ v: isValue(v) ? v : 0, series }))
      .sort((a, b) => b.v - a.v)
      .map(({ series }) => series);
  })();
  rows.forEach(({ row, i }, k) => {
    const cx = area.x + cellW * ((k % best.across) + 0.5);
    const cy =
      area.y + cellH * Math.floor(k / best.across) + (cellH - under) / 2;
    let order = row.map((_, series) => series);
    if (options.sort === 'all') {
      order = order.sort(
        (a, b) =>
          (isValue(row[b]) ? (row[b] as number) : 0) -
          (isValue(row[a]) ? (row[a] as number) : 0),
      );
    } else if (options.sort === 'first') order = firstOrder;
    const total = row.reduce<number>(
      (sum, v) => sum + (isValue(v) && v > 0 ? v : 0),
      0,
    );
    let angle = -Math.PI / 2;
    for (const series of order) {
      const v = row[series];
      if (!isValue(v) || v <= 0) continue;
      const sweep = (v / total) * Math.PI * 2;
      out.items.push({
        path: wedgePath(cx, cy, r, angle, angle + sweep),
        fill: colors[series],
        stroke: outline,
        role: 'wedge',
        series,
        row: i,
      });
      const middle = angle + sweep / 2;
      const at = sweep >= Math.PI * 2 - 1e-9 ? 0 : r * 0.62;
      const beside = thin(v / total, r);
      const cos = Math.cos(middle);
      const x = cx + (beside ? r + pad * 0.6 : at) * cos;
      const y =
        cy + (beside ? r + pad * 0.6 + px * 0.5 : at) * Math.sin(middle);
      const align = !beside
        ? ('center' as const)
        : cos > 0.2
          ? ('left' as const)
          : cos < -0.2
            ? ('right' as const)
            : ('center' as const);
      const color = beside ? options.textColor : s.on(colors[series]);
      const percent = `${formatGraphNumber(Math.round((v / total) * 100))}%`;
      const both = options.wedgeNames && options.values;
      if (options.wedgeNames) {
        out.labels.push({
          text: table.series[series],
          x,
          y: both ? y - px * 0.05 : y,
          px,
          align,
          valign: both ? 'bottom' : 'middle',
          role: 'wedge',
          color,
        });
      }
      if (options.values) {
        out.labels.push({
          text: percent,
          x,
          y: both ? y + px * 0.05 : y,
          px,
          align,
          valign: both ? 'top' : 'middle',
          role: 'value',
          color,
        });
      }
      angle += sweep;
    }
    if (named && table.labels[i]) {
      out.labels.push({
        text: table.labels[i],
        x: cx,
        y: cy + r + pad * 0.6,
        px,
        align: 'center',
        valign: 'top',
        role: 'category',
      });
    }
  });
}

/** Radar: a spoke per category, a closed line per series, the value axis out from the middle. */
function radar(s: Setup, out: GraphLayout) {
  const { table, options, px, pad, hair } = s;
  const n = table.labels.length;
  const count = table.series.length;
  const colors = graphColors(options.colors, count);
  const area = legend(s, table.series, colors, out.items, out.labels);
  const values = table.values.flat().filter(isValue);
  const axis = valueAxis(s, ...rangeOf(values));
  const names = options.labels ? widestOf(table.labels, px) : 0;
  const r = Math.max(
    1,
    Math.min(
      (area.width - 2 * (names + pad)) / 2,
      (area.height - 2 * (options.labels ? px * 1.8 : pad)) / 2,
    ),
  );
  const cx = area.x + area.width / 2;
  const cy = area.y + area.height / 2;
  out.plot = { x: cx - r, y: cy - r, width: r * 2, height: r * 2 };
  out.axis = axis;
  if (!n) return;
  const angleOf = (i: number) => -Math.PI / 2 + (Math.PI * 2 * i) / n;
  const span = axis.max - axis.min || 1;
  const reach = (v: number) =>
    ((clampTo(v, axis.min, axis.max) - axis.min) / span) * r;
  const at = (i: number, distance: number) => ({
    x: cx + distance * Math.cos(angleOf(i)),
    y: cy + distance * Math.sin(angleOf(i)),
  });
  const ring = (distance: number) =>
    linePath(
      Array.from({ length: n }, (_, i) => at(i, distance)),
      true,
    );
  for (const { value, text } of ticksOf(s, axis)) {
    const distance = reach(value);
    if (distance > 0 && (options.grid || value === axis.max)) {
      out.items.push({
        path: ring(distance),
        stroke: {
          color: value === axis.max ? options.textColor : options.gridColor,
          width: hair,
        },
        role: value === axis.max ? 'axis' : 'grid',
      });
    }
    out.labels.push({
      text,
      x: cx + pad * 0.3,
      y: cy - distance,
      px,
      align: 'left',
      valign: 'middle',
      role: 'tick',
    });
  }
  for (let i = 0; i < n; i++) {
    out.items.push({
      path: linePath([{ x: cx, y: cy }, at(i, r)]),
      stroke: { color: options.gridColor, width: hair },
      role: 'grid',
    });
    const label = table.labels[i];
    if (!options.labels || !label) continue;
    const cos = Math.cos(angleOf(i));
    const sin = Math.sin(angleOf(i));
    const p = at(i, r + pad);
    const name: GraphLabel = {
      text: label,
      x: p.x,
      y: p.y,
      px,
      align: cos > 0.3 ? 'left' : cos < -0.3 ? 'right' : 'center',
      valign: sin < -0.3 ? 'bottom' : sin > 0.3 ? 'top' : 'middle',
      role: 'category',
    };
    // Of more names than there is room for, those that stand clear.
    const letters = lettersOf(name);
    if (!out.labels.some((other) => meets(lettersOf(other), letters))) {
      out.labels.push(name);
    }
  }
  lines(
    s,
    out,
    colors,
    (series) =>
      table.values.map((row, i) =>
        at(i, reach(isValue(row[series]) ? (row[series] as number) : axis.min)),
      ),
    { closed: true },
  );
  if (options.values) {
    table.values.forEach((row, i) => {
      row.forEach((v, series) => {
        if (!isValue(v)) return;
        const p = at(i, reach(v));
        out.labels.push({
          text: s.value(v, series),
          x: p.x,
          y: p.y - markerSize(s) / 2 - px * 0.15,
          px,
          align: 'center',
          valign: 'bottom',
          role: 'value',
        });
      });
    });
  }
}

/** A graph of `table` laid out in a `width` × `height` box. */
export function graphLayout(
  table: GraphTable,
  options: GraphOptions,
  size: { width: number; height: number },
): GraphLayout {
  // On a background of its own, nothing runs up to its edge.
  const inset =
    options.background === 'transparent'
      ? 0
      : Math.min(
          Math.max(1, options.fontPx) * 1.1,
          Math.min(size.width, size.height) / 8,
        );
  const box = {
    x: inset,
    y: inset,
    width: size.width - 2 * inset,
    height: size.height - 2 * inset,
  };
  const s = setup(table, options, box);
  const out: GraphLayout = {
    items: [],
    labels: [],
    plot: box,
    axis: null,
  };
  if (options.background !== 'transparent') {
    out.items.push({
      path: rectPath(0, 0, size.width, size.height),
      fill: options.background,
      role: 'background',
    });
  }
  if (!table.series.length || !table.values.length) return out;
  switch (options.type) {
    case 'bar':
    case 'stacked-bar':
      sideways(s, out);
      break;
    case 'scatter':
      scatter(s, out);
      break;
    case 'pie':
      pies(s, out);
      break;
    case 'radar':
      radar(s, out);
      break;
    default:
      upright(s, out);
  }
  return out;
}
