import { prop } from '../../schema';
import { defineLayer } from '../define';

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

export const LAYOUT_OPTIONS = Object.entries(LAYOUTS).map(
  ([value, layout]) => ({
    value,
    label: layout.label,
  }),
);

const MAX_OTHERS =
  Math.max(...Object.values(LAYOUTS).map((l) => l.cells.length)) - 1;

export const collage = defineLayer({
  kind: 'collage',
  label: 'Collage',
  description:
    'Lays this photo out with other open photos in a grid, a strip or a mosaic.',
  role: 'geometry',
  props: {
    layout: prop.select({
      label: 'Layout',
      default: 'grid-4',
      options: LAYOUT_OPTIONS,
    }),
    photos: prop.photos({
      label: 'Other photos',
      hint: 'This photo takes the first spot. Pick open photos for the rest.',
      default: [],
      max: MAX_OTHERS,
    }),
    cell: prop.select({
      label: 'Cell shape',
      default: '1:1',
      options: [
        { value: 'photo', label: 'Like this photo' },
        { value: '1:1', label: '1:1' },
        { value: '4:5', label: '4:5' },
        { value: '3:4', label: '3:4' },
        { value: '4:3', label: '4:3' },
        { value: '3:2', label: '3:2' },
        { value: '16:9', label: '16:9' },
      ],
    }),
    fit: prop.select({
      label: 'Fit',
      default: 'cover',
      options: [
        { value: 'cover', label: 'Fill cells' },
        { value: 'contain', label: 'Show whole photos' },
      ],
    }),
    width: prop.number({
      label: 'Width',
      default: 2400,
      min: 200,
      max: 8000,
      unit: 'px',
    }),
    gap: prop.number({
      label: 'Gap',
      hint: 'Space between photos, as a share of the width.',
      default: 1.5,
      min: 0,
      max: 10,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    padding: prop.number({
      label: 'Outer margin',
      default: 3,
      min: 0,
      max: 15,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    radius: prop.number({
      label: 'Corner radius',
      default: 0,
      min: 0,
      max: 50,
      unit: '%',
      slider: true,
    }),
    background: prop.color({
      label: 'Background',
      default: '#ffffff',
      alpha: true,
    }),
  },
});
