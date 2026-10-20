/*
 * A graph's data sheet, as Illustrator's Graph Data window holds it: a
 * table typed or pasted as text (tab, comma or semicolon separated, as a
 * spreadsheet copies it). The first row names the series when it has
 * words (or its first cell is empty), the first column names the rows
 * (categories) when it has words; a quoted cell is always a word, so
 * years can name series or rows ("2024"). Pure functions: the worker
 * draws and the tests read the same table.
 */

export type GraphTable = {
  /** A name for each series (column of numbers). */
  series: string[];
  /** A name for each row (category); '' when the sheet names none. */
  labels: string[];
  /** The numbers, a row per category and a column per series; null when empty. */
  values: (number | null)[][];
  /**
   * The most decimal places typed in each series' cells (16.0 and 15.2:
   * 1), so its numbers are written alike; none when not read from text.
   */
  decimals?: number[];
};

/** Enough for any graph a person reads, bounded for drawing. */
export const MAX_GRAPH_ROWS = 100;
export const MAX_GRAPH_SERIES = 24;

type Cell = { text: string; quoted: boolean };

/** The separator a sheet's first line uses: tab, then comma, then semicolon. */
function separatorOf(line: string): string {
  let inQuotes = false;
  const counts: Record<string, number> = { '\t': 0, ',': 0, ';': 0 };
  for (const char of line) {
    if (char === '"') inQuotes = !inQuotes;
    else if (!inQuotes && char in counts) counts[char] += 1;
  }
  if (counts['\t']) return '\t';
  if (counts[',']) return ',';
  if (counts[';']) return ';';
  return '\t';
}

/** One line's cells, with quotes ("a, b", "" for a quote) read as CSV has them. */
function cellsOf(line: string, separator: string): Cell[] {
  const cells: Cell[] = [];
  let text = '';
  let quoted = false;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"' && line[i + 1] === '"') {
        text += '"';
        i += 1;
      } else if (char === '"') inQuotes = false;
      else text += char;
    } else if (char === '"' && !text.trim()) {
      inQuotes = true;
      quoted = true;
      text = '';
    } else if (char === separator) {
      cells.push({ text: quoted ? text : text.trim(), quoted });
      text = '';
      quoted = false;
    } else text += char;
  }
  cells.push({ text: quoted ? text : text.trim(), quoted });
  return cells;
}

/**
 * A cell's number, or null when it is a word or empty. Spaces and
 * underscores between digits are left out, and commas too where they
 * don't separate cells (1,234 pasted from a tab-separated sheet); a minus
 * may be typographic (−).
 */
export function cellNumber(text: string, separator = ','): number | null {
  let clean = text.replace(/[\s_]/g, '').replace(/−/g, '-');
  if (separator !== ',') clean = clean.replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?%?$/i.test(clean)) return null;
  const value = Number(clean.replace(/%$/, ''));
  return Number.isFinite(value) ? value : null;
}

/** The decimal places a number cell is typed with: 2 for 1.50, 0 for 3e2. */
function typedDecimals(text: string): number {
  const digits = text.replace(/[\s_]/g, '').match(/\.(\d+)/);
  return digits && !/e/i.test(text) ? digits[1].length : 0;
}

/**
 * A sheet's rows of cell words, as typed or pasted (tab, comma or
 * semicolon separated, quotes read as CSV has them); empty lines left out.
 */
export function parseTable(text: string): string[][] {
  const lines = String(text)
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim());
  if (!lines.length) return [];
  const separator = separatorOf(lines[0]);
  return lines.map((line) => cellsOf(line, separator).map((cell) => cell.text));
}

/** The table a data sheet's text holds. */
export function parseGraphData(text: string): GraphTable {
  const lines = String(text)
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim());
  if (!lines.length) return { series: [], labels: [], values: [] };
  const separator = separatorOf(lines[0]);
  const rows = lines.map((line) => cellsOf(line, separator));
  const isNumber = (cell: Cell | undefined) =>
    !!cell && !cell.quoted && cellNumber(cell.text, separator) !== null;
  const isWord = (cell: Cell | undefined) =>
    !!cell && cell.text.trim() !== '' && !isNumber(cell);
  const first = rows[0];
  const corner = first[0].text.trim() === '' && !first[0].quoted;
  const header =
    (corner && first.length > 1) ||
    first.slice(1).some(isWord) ||
    (first.length === 1 && isWord(first[0]));
  const body = header ? rows.slice(1) : rows;
  const named =
    (header && corner) ||
    body.some((row) => row.length > 1 && isWord(row[0])) ||
    (header && isWord(first[0]) && body.some((row) => isWord(row[0])));
  const skip = named ? 1 : 0;
  const width = Math.min(
    MAX_GRAPH_SERIES,
    Math.max(0, ...rows.map((row) => row.length - skip)),
  );
  const kept = body.slice(0, MAX_GRAPH_ROWS);
  const numberCell = (row: Cell[], i: number) => {
    const cell = row[i + skip];
    return cell && !cell.quoted && cellNumber(cell.text, separator) !== null
      ? cell
      : null;
  };
  return {
    series: Array.from({ length: width }, (_, i) => {
      const name = header ? first[i + skip]?.text.trim() : '';
      return name || `Series ${i + 1}`;
    }),
    labels: kept.map((row) => (named ? (row[0]?.text.trim() ?? '') : '')),
    values: kept.map((row) =>
      Array.from({ length: width }, (_, i) => {
        const cell = row[i + skip];
        return cell && !cell.quoted ? cellNumber(cell.text, separator) : null;
      }),
    ),
    decimals: Array.from({ length: width }, (_, i) =>
      Math.max(
        0,
        ...kept.map((row) => {
          const cell = numberCell(row, i);
          return cell ? typedDecimals(cell.text) : 0;
        }),
      ),
    ),
  };
}

/** A value axis: from `min` to `max` in steps of `step`. */
export type GraphAxis = { min: number; max: number; step: number };

/** `value` without the float dust arithmetic leaves (0.30000000000000004). */
export const tidy = (value: number) => Number(value.toPrecision(12));

/** The smallest step of 1, 2, 2.5 or 5 times a power of ten at least `raw`. */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  for (const factor of [1, 2, 2.5, 5, 10]) {
    const step = tidy(factor * power);
    if (step >= raw * (1 - 1e-9)) return step;
  }
  return tidy(10 * power);
}

/**
 * An axis that holds `low`–`high` in about `divisions` round steps, as
 * Illustrator calculates one: from zero when `zero` (columns grow from
 * it), the ends on whole steps.
 */
export function niceAxis(
  low: number,
  high: number,
  divisions = 5,
  zero = true,
): GraphAxis {
  let min = Number.isFinite(low) ? low : 0;
  let max = Number.isFinite(high) ? high : 0;
  if (zero) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  if (max === min) {
    if (max === 0) max = 1;
    else if (max > 0) min = zero ? 0 : max - Math.abs(max) / 2;
    else max = zero ? 0 : min + Math.abs(min) / 2;
    if (max === min) max = min + 1;
  }
  const step = niceStep((max - min) / Math.max(1, Math.round(divisions)));
  return {
    min: tidy(Math.floor(tidy(min / step)) * step),
    max: tidy(Math.ceil(tidy(max / step)) * step),
    step,
  };
}

/**
 * The axis set by hand (Illustrator's Override Calculated Values): `min`
 * to `max` in `divisions` equal steps; calculated when it holds nothing.
 */
export function fixedAxis(
  min: number,
  max: number,
  divisions: number,
): GraphAxis | null {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return null;
  }
  return { min, max, step: (max - min) / Math.max(1, Math.round(divisions)) };
}

/** The values an axis marks, from its start to its end. */
export function axisTicks(axis: GraphAxis): number[] {
  const count = Math.round((axis.max - axis.min) / axis.step);
  if (!(count > 0) || count > 1000) return [axis.min, axis.max];
  return Array.from({ length: count + 1 }, (_, i) =>
    tidy(axis.min + i * axis.step),
  );
}

/** How many decimals a step needs to tell its marks apart (2.5 needs one). */
export function stepDecimals(step: number): number {
  for (let decimals = 0; decimals < 8; decimals++) {
    if (Math.abs(tidy(step * 10 ** decimals) % 1) < 1e-9) return decimals;
  }
  return 8;
}

/** A number as a graph writes it: `decimals` places, else as short as it is. */
export function formatGraphNumber(value: number, decimals?: number): string {
  const text =
    decimals === undefined ? String(tidy(value)) : value.toFixed(decimals);
  return text === '-0' ? '0' : text.replace(/^-0(\.0+)?$/, '0$1');
}

/** Colors a graph's series take in turn when none are given. */
export const GRAPH_PALETTE = [
  '#3b6fd4',
  '#e8833a',
  '#3aa57a',
  '#d64b5b',
  '#8a63c9',
  '#c9a227',
  '#2b9fbf',
  '#a8568a',
  '#6b7d32',
  '#7a7a7a',
];

/**
 * The series' colors: the hex colors in `text` (any separators) in turn,
 * then the palette's; `count` of them.
 */
export function graphColors(text: string, count: number): string[] {
  const given = String(text).match(
    /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi,
  );
  const list = given?.length
    ? given.map((c) => c.toLowerCase())
    : GRAPH_PALETTE;
  return Array.from({ length: count }, (_, i) => list[i % list.length]);
}
