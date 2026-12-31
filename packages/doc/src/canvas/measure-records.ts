import {
  type AreaMeasure,
  type AreaPartMeasure,
  DEFAULT_PPI,
  fromPixels,
  type LineMeasure,
  type Unit,
} from '@photo/engine';

import type {
  DocumentLayout,
  MeasureKey,
  MeasureRecord,
  MeasureScale,
  PhotoDocument,
} from '../document';
import type { Edit } from '../edit';
import { withLayout } from './guides';

/*
 * What is measured, said in the unit the document is measured in or in what
 * a length in the picture is for real (Photoshop's Set Measurement Scale),
 * and kept as lines of a record that stays with the work (its Measurement
 * Log, which is gone once the file is closed): named, taken away, and
 * written as a table a spreadsheet reads. Each change one undo.
 */

export const MEASURE_KEYS = [
  'count',
  'length',
  'dx',
  'dy',
  'angle',
  'area',
  'perimeter',
  'circularity',
  'x',
  'y',
  'width',
  'height',
  'gray',
  'grayMin',
  'grayMax',
  'grayMedian',
  'density',
] as const satisfies readonly MeasureKey[];

/** The keys that are lengths, and those that are areas; the rest have no unit. */
const LENGTHS = new Set<MeasureKey>([
  'length',
  'dx',
  'dy',
  'perimeter',
  'x',
  'y',
  'width',
  'height',
]);
const AREAS = new Set<MeasureKey>(['area', 'density']);

/** What a value is in: the record's unit, that squared, or nothing. */
export const measureUnitOf = (key: MeasureKey, unit: string): string =>
  LENGTHS.has(key) ? unit : AREAS.has(key) ? `${unit}²` : '';

type Laid = Pick<PhotoDocument, 'layout'>;

/** Six figures, or a tenth where there are more: what a line drawn by hand can say. */
const tidy = (value: number) =>
  Math.abs(value) >= 1e5
    ? Math.round(value * 10) / 10
    : Number(value.toPrecision(6));

/** What lengths are said in when measured, and how long a pixel is in it: the real length when one is set, else the document's unit (pixels for percent). */
export function measuredIn({ layout }: Laid): { unit: string; pixel: number } {
  if (layout?.scale) {
    const { pixels, length, unit } = layout.scale;
    return { unit, pixel: length / pixels };
  }
  const unit: Unit =
    layout?.units && layout.units !== '%' ? layout.units : 'px';
  return {
    unit,
    pixel: fromPixels(1, unit, layout?.ppi ?? DEFAULT_PPI) ?? 1,
  };
}

type Values = MeasureRecord['values'];

/** Values in pixels, in what the document measures in. */
function inUnit(
  photo: Laid,
  values: Values,
): Pick<MeasureRecord, 'unit' | 'values'> {
  const { unit, pixel } = measuredIn(photo);
  return {
    unit,
    values: Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        key,
        tidy(
          LENGTHS.has(key as MeasureKey)
            ? value * pixel
            : AREAS.has(key as MeasureKey)
              ? value * pixel * pixel
              : value,
        ),
      ]),
    ),
  };
}

/** A line between two points (0–1 of `frame`), as it is recorded. */
export const lineValues = (line: LineMeasure): Values => ({
  length: line.length,
  dx: line.dx,
  dy: line.dy,
  angle: line.angle,
});

export const areaValues = ({
  area,
  perimeter,
  circularity,
  bounds,
  gray,
  integratedDensity,
}: AreaMeasure): Values => ({
  area,
  perimeter,
  circularity,
  ...bounds,
  ...(gray
    ? {
        gray: gray.mean,
        grayMin: gray.min,
        grayMax: gray.max,
        grayMedian: gray.median,
      }
    : {}),
  ...(integratedDensity === undefined ? {} : { density: integratedDensity }),
});

export const partValues = ({
  area,
  perimeter,
  circularity,
  bounds,
  gray,
}: AreaPartMeasure): Values => ({
  area,
  perimeter,
  circularity,
  ...bounds,
  ...(gray === undefined ? {} : { gray }),
});

/** Something measured (pixels), to be recorded. */
export type Measured = Pick<MeasureRecord, 'of'> & {
  name?: string;
  values: Values;
};

const recordsOf = (photo: Laid) => photo.layout?.records ?? [];

const withRecords = (
  photo: PhotoDocument,
  records: MeasureRecord[],
): DocumentLayout => {
  const { records: _old, ...rest } = photo.layout ?? {};
  return records.length ? { ...rest, records } : rest;
};

const NAMES: Record<MeasureRecord['of'], string> = {
  line: 'Line',
  area: 'Selection',
  part: 'Part',
  count: 'Count',
};

/** Measurements kept, each a line, named on from those of its kind there are; their ids. */
export function addRecords(
  photo: PhotoDocument,
  measured: readonly Measured[],
): Edit<string[]> | null {
  if (!measured.length) return null;
  const records = [...recordsOf(photo)];
  const numbers = new Map<string, number>();
  for (const { of } of records) numbers.set(of, (numbers.get(of) ?? 0) + 1);
  const ids: string[] = [];
  for (const { of, name, values } of measured) {
    const number = (numbers.get(of) ?? 0) + 1;
    numbers.set(of, number);
    const id = crypto.randomUUID();
    ids.push(id);
    records.push({
      id,
      name: name?.trim() || `${NAMES[of]} ${number}`,
      of,
      ...inUnit(photo, values),
    });
  }
  return withLayout(
    photo,
    'Record measurements',
    withRecords(photo, records),
    ids,
  );
}

/** Lines taken from the record (all of them when `ids` is null). */
export function removeRecords(
  photo: PhotoDocument,
  ids: readonly string[] | null,
): Edit<true> | null {
  const records = recordsOf(photo);
  const kept = ids ? records.filter(({ id }) => !ids.includes(id)) : [];
  if (kept.length === records.length) return null;
  return withLayout(
    photo,
    'Delete measurements',
    withRecords(photo, kept),
    true,
  );
}

export function renameRecord(
  photo: PhotoDocument,
  id: string,
  name: string,
): Edit<true> | null {
  const said = name.trim();
  const records = recordsOf(photo);
  if (!said || !records.some((each) => each.id === id)) return null;
  return withLayout(
    photo,
    'Rename measurement',
    withRecords(
      photo,
      records.map((each) => (each.id === id ? { ...each, name: said } : each)),
    ),
    true,
    `record:${id}`,
  );
}

/** What a length in the picture is for real; null goes back to the document's unit. What was recorded stays as it was said. */
export function setMeasureScale(
  photo: PhotoDocument,
  scale: MeasureScale | null,
): Edit<true> | null {
  const { scale: _old, ...rest } = photo.layout ?? {};
  if (!scale) return withLayout(photo, 'Measurement scale', rest, true);
  const unit = scale.unit.trim();
  if (!(scale.pixels > 0) || !(scale.length > 0) || !unit) return null;
  return withLayout(
    photo,
    'Measurement scale',
    {
      ...rest,
      scale: { pixels: scale.pixels, length: scale.length, unit },
    },
    true,
  );
}

/** The counts as lines of the record: each group's number, what Photoshop only adds up. */
export const countsMeasured = (photo: Laid): Measured[] =>
  (photo.layout?.counts ?? []).flatMap(({ name, points }) =>
    points.length
      ? [{ of: 'count' as const, name, values: { count: points.length } }]
      : [],
  );

/** The columns that say something in any of these lines. */
export const recordKeys = (records: readonly MeasureRecord[]): MeasureKey[] =>
  MEASURE_KEYS.filter((key) =>
    records.some(({ values }) => values[key] !== undefined),
  );

/** A cell a spreadsheet reads as what it says: a name that begins as a formula does is not one. */
const cell = (value: string | number) => {
  if (typeof value === 'number') return String(value);
  const plain = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(plain) ? `"${plain.replaceAll('"', '""')}"` : plain;
};

/**
 * The record as a CSV file's text: a line each, a column for what any of
 * them says, `say` the words of the columns. Lines in different units each
 * say theirs.
 */
export function recordsCsv(
  records: readonly MeasureRecord[],
  say: (key: MeasureKey | 'name' | 'unit') => string = (key) => key,
): string {
  const keys = recordKeys(records);
  const lines = [
    [say('name'), ...keys.map(say), say('unit')],
    ...records.map(({ name, unit, values }) => [
      name,
      ...keys.map((key) => values[key] ?? ''),
      unit,
    ]),
  ];
  // Marked as UTF-8, so a spreadsheet reads names in any script.
  return `\uFEFF${lines.map((line) => line.map(cell).join(',')).join('\r\n')}\r\n`;
}
