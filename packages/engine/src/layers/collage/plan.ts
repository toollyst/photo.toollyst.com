import { parseAspect } from '../../core/place/geometry';
import type { Size } from '../../core/types';
import type { PropsOf } from '../../schema';
import type { collage } from './spec';

/*
 * Where a collage puts its photos, for both engines: the canvas, and for
 * each cell its rounded box and where its photo is drawn (filling it,
 * cropping the middle, or fitting whole). Pure.
 */

/** A cell in grid units: column, row, width and height. */
export type Cell = [x: number, y: number, w: number, h: number];

type Layout = {
  label: string;
  columns: number;
  rows: number;
  cells: Cell[];
  /**
   * Joins every photo in a line at its own shape (same height in a row, same
   * width in a column) instead of filling cells.
   */
  join?: 'row' | 'column';
};

const grid = (columns: number, rows: number): Cell[] =>
  Array.from({ length: columns * rows }, (_, i) => [
    i % columns,
    Math.floor(i / columns),
    1,
    1,
  ]);

/**
 * Collage layouts. The photo the step belongs to fills the first cell; the
 * others take the photos picked in `photos`, in order.
 */
export const LAYOUTS: Record<string, Layout> = {
  'join-row': {
    label: 'Joined side by side',
    columns: 0,
    rows: 0,
    cells: [],
    join: 'row',
  },
  'join-column': {
    label: 'Joined top to bottom',
    columns: 0,
    rows: 0,
    cells: [],
    join: 'column',
  },
  'row-2': { label: 'Side by side', columns: 2, rows: 1, cells: grid(2, 1) },
  'column-2': { label: 'Stacked', columns: 1, rows: 2, cells: grid(1, 2) },
  'row-3': { label: 'Three across', columns: 3, rows: 1, cells: grid(3, 1) },
  'grid-4': { label: '2 × 2 grid', columns: 2, rows: 2, cells: grid(2, 2) },
  'grid-6': { label: '3 × 2 grid', columns: 3, rows: 2, cells: grid(3, 2) },
  'grid-9': { label: '3 × 3 grid', columns: 3, rows: 3, cells: grid(3, 3) },
  'big-left': {
    label: 'One big, two small',
    columns: 2,
    rows: 2,
    cells: [
      [0, 0, 1, 2],
      [1, 0, 1, 1],
      [1, 1, 1, 1],
    ],
  },
  'big-top': {
    label: 'One wide, three below',
    columns: 3,
    rows: 2,
    cells: [
      [0, 0, 3, 1],
      [0, 1, 1, 1],
      [1, 1, 1, 1],
      [2, 1, 1, 1],
    ],
  },
  'strip-4': {
    label: 'Photo strip of 4',
    columns: 1,
    rows: 4,
    cells: grid(1, 4),
  },
  'strip-3': {
    label: 'Photo strip of 3',
    columns: 1,
    rows: 3,
    cells: grid(1, 3),
  },
  'double-strip': {
    label: 'Two photo strips',
    columns: 2,
    rows: 4,
    cells: grid(2, 4),
  },
};

type Box = { x: number; y: number; w: number; h: number };

export type CollageCell = {
  /** The cell, its corners rounded `radius` px; the photo shows only inside. */
  box: Box;
  radius: number;
  /** The photo's index in `images` (0 is this photo), or null for an empty spot. */
  image: number | null;
  /** Where the photo is drawn, whole (it may reach past the box). */
  drawn: Box | null;
};

export type CollagePlan = {
  width: number;
  height: number;
  cells: CollageCell[];
};

/**
 * An empty spot's quiet placeholder, so it's clear a photo goes there:
 * straight RGBA, 0–1, and as a canvas color.
 */
export const PLACEHOLDER = [128 / 255, 128 / 255, 128 / 255, 0.18] as const;
export const PLACEHOLDER_CSS = 'rgba(128,128,128,0.18)';

/** `image` drawn into `box`, filling it (cropping the middle) or fitting it whole. */
function drawnInto(image: Size, box: Box, fit: string): Box {
  const scale =
    fit === 'contain'
      ? Math.min(box.w / image.width, box.h / image.height)
      : Math.max(box.w / image.width, box.h / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/**
 * The collage of `images` (this photo first, then the others picked;
 * null for one not open), sizes given in pixels of the full image times
 * `scale`. The canvas's size is fractional, as asked; a canvas rounds it.
 */
export function collagePlan(
  images: (Size | null)[],
  props: PropsOf<typeof collage.props>,
  scale: number,
): CollagePlan {
  const layout = LAYOUTS[props.layout] ?? LAYOUTS['grid-4'];
  const width = props.width * scale;
  const gap = (width * props.gap) / 100;
  const pad = (width * props.padding) / 100;
  if (layout.join) {
    // Every photo in one line, each at its own shape, scaled to share a
    // height (or width).
    const shown = images.flatMap((image, i) => (image ? [{ image, i }] : []));
    const inner = width - pad * 2;
    const row = layout.join === 'row';
    const sum = shown.reduce(
      (total, { image }) =>
        total + (row ? image.width / image.height : image.height / image.width),
      0,
    );
    const across = row ? (inner - gap * (shown.length - 1)) / sum : inner;
    if (across <= 1) throw new Error('The gaps leave no room for photos.');
    const height = row
      ? across + pad * 2
      : pad * 2 +
        gap * (shown.length - 1) +
        shown.reduce(
          (total, { image }) => total + (inner * image.height) / image.width,
          0,
        );
    let offset = pad;
    const cells = shown.map(({ image, i }) => {
      const w = row ? (across * image.width) / image.height : inner;
      const h = row ? across : (inner * image.height) / image.width;
      const box = row
        ? { x: offset, y: pad, w, h }
        : { x: pad, y: offset, w, h };
      offset += (row ? w : h) + gap;
      return {
        box,
        radius: (Math.min(w, h) * props.radius) / 100,
        image: i,
        drawn: box,
      };
    });
    return { width, height, cells };
  }
  const first = images[0];
  const aspect =
    props.cell === 'photo' && first
      ? first.width / first.height
      : parseAspect(props.cell) || 1;
  const cellW = (width - pad * 2 - gap * (layout.columns - 1)) / layout.columns;
  if (cellW <= 1) throw new Error('The gaps leave no room for photos.');
  const cellH = cellW / aspect;
  const height = pad * 2 + cellH * layout.rows + gap * (layout.rows - 1);
  const radius = (Math.min(cellW, cellH) * props.radius) / 100;
  const cells = layout.cells.map(([x, y, w, h], i) => {
    const box = {
      x: pad + x * (cellW + gap),
      y: pad + y * (cellH + gap),
      w: w * cellW + (w - 1) * gap,
      h: h * cellH + (h - 1) * gap,
    };
    const image = images[i] ?? null;
    return {
      box,
      radius,
      image: image ? i : null,
      drawn: image ? drawnInto(image, box, props.fit) : null,
    };
  });
  return { width, height, cells };
}
