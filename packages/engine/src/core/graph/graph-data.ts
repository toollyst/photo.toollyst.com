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

type Cell = { text: string; quoted: boolean };

/** The separator a sheet's first line uses: tab, then comma, then semicolon. */
function separatorOf(text: string): string {
  let inQuotes = false;
  const counts: Record<string, number> = { '\t': 0, ',': 0, ';': 0 };
  for (const char of text) {
    if (char === '"') inQuotes = !inQuotes;
    else if (inQuotes) continue;
    else if (isBreak(char)) break;
    else if (char in counts) counts[char] += 1;
  }
  if (counts['\t']) return '\t';
  if (counts[',']) return ',';
  if (counts[';']) return ';';
  return '\t';
}

const isBreak = (char: string) => char === '\n' || char === '\r';

/** Where the quote opened just before `from` closes its cell; -1 when it doesn't: then it is only a mark. */
function closing(text: string, from: number, separator: string): number {
  for (let i = text.indexOf('"', from); i >= 0; i = text.indexOf('"', i + 1)) {
    if (text[i + 1] === '"') {
      i += 1;
      continue;
    }
    let after = i + 1;
    while (text[after] === ' ') after += 1;
    const next = text[after];
    const ends = next === undefined || next === separator || isBreak(next);
    return ends ? i : -1;
  }
  return -1;
}

/**
 * A sheet's rows, with quotes ("a, b", "" for a quote) read as CSV has
 * them: a line break in quotes is in its cell. Empty lines are left out,
 * and what a file may start with: a byte order mark, and Excel's line that
 * names the separator.
 */
function rowsOf(sheet: string): { rows: Cell[][]; separator: string } {
  const named = /^\uFEFF?sep=(.)\r?\n/i.exec(sheet);
  const text = sheet.slice(named?.[0].length ?? 0).replace(/^\uFEFF/, '');
  const separator = named?.[1] ?? separatorOf(text.replace(/^\s*\n/, ''));
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let cell = '';
  let quoted = false;
  let isEmpty = true;
  const endCell = () => {
    row.push({ text: quoted ? cell : cell.trim(), quoted });
    cell = '';
    quoted = false;
  };
  const endRow = () => {
    endCell();
    if (!isEmpty) rows.push(row);
    row = [];
    isEmpty = true;
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (isBreak(char)) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      endRow();
      continue;
    }
    if (char.trim()) isEmpty = false;
    if (char === separator) {
      endCell();
      continue;
    }
    const end =
      char === '"' && !cell.trim() ? closing(text, i + 1, separator) : -1;
    if (end < 0) {
      cell += char;
      continue;
    }
    quoted = true;
    cell = text.slice(i + 1, end).replaceAll('""', '"');
    i = end;
  }
  endRow();
  return { rows, separator };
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
  return rowsOf(String(text)).rows.map((row) => row.map((cell) => cell.text));
}

/**
 * A sheet's text as its cells: which of them are names (`header`: the first
 * row's; `skip`: how many columns before the numbers), and how many columns
 * of numbers there are.
 */
function readSheet(text: string) {
  const { rows, separator } = rowsOf(String(text));
  if (!rows.length) return null;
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
  // Every row and column (Illustrator's graph data has no limit); a loop,
  // not a spread, so a long sheet doesn't overflow the call stack.
  let width = 0;
  for (const row of rows) width = Math.max(width, row.length - skip);
  return { separator, first, header, body, named, skip, width };
}

/** The table a data sheet's text holds. */
export function parseGraphData(text: string): GraphTable {
  const sheet = readSheet(text);
  if (!sheet) return { series: [], labels: [], values: [] };
  const { separator, first, header, body: kept, named, skip, width } = sheet;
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
    decimals: Array.from({ length: width }, (_, i) => {
      let most = 0;
      for (const row of kept) {
        const cell = numberCell(row, i);
        if (cell) most = Math.max(most, typedDecimals(cell.text));
      }
      return most;
    }),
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

/** A number as a graph writes it: `decimals` places, else as short as it is; 1,200 for 1200 by `thousands`. */
export function formatGraphNumber(
  value: number,
  decimals?: number,
  thousands = false,
): string {
  const text =
    decimals === undefined ? String(tidy(value)) : value.toFixed(decimals);
  const plain = text === '-0' ? '0' : text.replace(/^-0(\.0+)?$/, '0$1');
  if (!thousands || /e/i.test(plain)) return plain;
  const [whole, part] = plain.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return part === undefined ? grouped : `${grouped}.${part}`;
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

/* The sheet as a hand edits it */

/** A graph's data as a sheet's cells, as typed: a name for each series and row, and what is in each cell. */
export type GraphSheet = {
  series: string[];
  rows: { name: string; cells: string[] }[];
};

/** A graph's data as cells; one series and one row at the least. */
export function graphSheetOf(text: string): GraphSheet {
  const sheet = readSheet(text);
  if (!sheet?.width) {
    return { series: [''], rows: [{ name: '', cells: [''] }] };
  }
  const { separator, first, header, body, named, skip, width } = sheet;
  const cells = (row: readonly Cell[] | null) =>
    Array.from({ length: width }, (_, i) => row?.[i + skip]?.text ?? '');
  // A number with a comma in it, where commas part cells, was no number: as
  // the sheet is written again it stays none.
  const plain = (text: string) =>
    separator === ',' && text.includes(',') ? text.replace(/,/g, ' ') : text;
  const rows = body.map((row) => ({
    name: named ? (row[0]?.text ?? '') : '',
    cells: cells(row).map(plain),
  }));
  return {
    series: cells(header ? first : null),
    rows: rows.length ? rows : [{ name: '', cells: cells(null) }],
  };
}

/** A name as a sheet's text has it: quoted where it would be read as a number, or is told apart by nothing. */
const nameCell = (name: string, empty = false) =>
  empty || cellNumber(name, '\t') !== null || /^\s*"|\s$|^\s/.test(name)
    ? `"${name.replace(/"/g, '""')}"`
    : name;

const noTabs = (text: string) => text.replace(/[\t\r\n]+/g, ' ');

/** Cells as a graph's data: names stay names, though they are years, and empty rows stay. */
export function graphSheetText({ series, rows }: GraphSheet): string {
  const line = (name: string, cells: readonly string[]) =>
    [name, ...cells].join('\t');
  return [
    line(
      '',
      series.map((name, i) =>
        // Of all without a name one is quoted: the line is there still.
        nameCell(noTabs(name), !i && series.every((each) => !each.trim())),
      ),
    ),
    ...rows.map(({ name, cells }) =>
      line(
        nameCell(noTabs(name), !name && cells.every((cell) => !cell.trim())),
        cells.map(noTabs),
      ),
    ),
  ].join('\n');
}

/** A cell of a sheet: row −1 has the series' names, column −1 the rows'. */
export type SheetPlace = { row: number; column: number };

export const sheetCell = (sheet: GraphSheet, { row, column }: SheetPlace) =>
  row < 0
    ? (sheet.series[column] ?? '')
    : column < 0
      ? (sheet.rows[row]?.name ?? '')
      : (sheet.rows[row]?.cells[column] ?? '');

/** Puts a block of cells in a sheet from a place on, as many rows and series more as it takes. */
export function withCells(
  sheet: GraphSheet,
  { row, column }: SheetPlace,
  block: readonly (readonly string[])[],
): GraphSheet {
  let wide = sheet.series.length;
  for (const cells of block) wide = Math.max(wide, column + cells.length);
  const long = Math.max(sheet.rows.length, row + block.length);
  const put = (at: number, now: readonly string[], first: number) =>
    now.map((cell, i) => block[at - row]?.[first + i - column] ?? cell);
  const pad = (cells: readonly string[]) => [
    ...cells,
    ...Array<string>(wide - cells.length).fill(''),
  ];
  return {
    series: put(-1, pad(sheet.series), 0),
    rows: Array.from({ length: long }, (_, at) => {
      const now = sheet.rows[at] ?? { name: '', cells: [] };
      if (at < row || at >= row + block.length) {
        return now.cells.length === wide
          ? now
          : { ...now, cells: pad(now.cells) };
      }
      const [name] = put(at, [now.name], -1);
      return { name, cells: put(at, pad(now.cells), 0) };
    }),
  };
}

/** `list` with `count` of `from` on taken out and put before what was at `to`. */
const movedIn = <T>(
  list: readonly T[],
  from: number,
  to: number,
  count = 1,
) => {
  const rest = [...list.slice(0, from), ...list.slice(from + count)];
  const at = to > from ? to - count : to;
  return [
    ...rest.slice(0, at),
    ...list.slice(from, from + count),
    ...rest.slice(at),
  ];
};

/** An empty row before the one at `at`. */
export const withRow = (sheet: GraphSheet, at: number): GraphSheet => ({
  ...sheet,
  rows: [
    ...sheet.rows.slice(0, at),
    { name: '', cells: sheet.series.map(() => '') },
    ...sheet.rows.slice(at),
  ],
});

/** Without a row; one stays. */
export const withoutRow = (sheet: GraphSheet, at: number): GraphSheet =>
  sheet.rows.length < 2
    ? sheet
    : { ...sheet, rows: sheet.rows.filter((_, i) => i !== at) };

/** A row put before the one at `to`. */
export const withRowAt = (
  sheet: GraphSheet,
  from: number,
  to: number,
): GraphSheet => ({ ...sheet, rows: movedIn(sheet.rows, from, to) });

/**
 * A sheet's series changed, each with its color: `colors` is one for each
 * series, or for each two of a scatter (`per` 2, whose series are pairs).
 */
export type Colored = { sheet: GraphSheet; colors: string[] };

const acrossAll = (
  sheet: GraphSheet,
  change: (cells: readonly string[]) => string[],
): GraphSheet => ({
  series: change(sheet.series),
  rows: sheet.rows.map((row) => ({ ...row, cells: change(row.cells) })),
});

/** An empty series (or pair) before the one at `at`, in a color no other has. */
export function withSeries(
  { sheet, colors }: Colored,
  at: number,
  per = 1,
): Colored {
  const color =
    GRAPH_PALETTE.find((each) => !colors.includes(each)) ??
    GRAPH_PALETTE[colors.length % GRAPH_PALETTE.length];
  const empty = Array<string>(per).fill('');
  return {
    sheet: acrossAll(sheet, (cells) => [
      ...cells.slice(0, at * per),
      ...empty,
      ...cells.slice(at * per),
    ]),
    colors: [...colors.slice(0, at), color, ...colors.slice(at)],
  };
}

/** Without a series (or pair), its color gone with it; one stays. */
export function withoutSeries(now: Colored, at: number, per = 1): Colored {
  if (now.sheet.series.length <= per) return now;
  return {
    sheet: acrossAll(now.sheet, (cells) =>
      cells.filter((_, i) => i < at * per || i >= (at + 1) * per),
    ),
    colors: now.colors.filter((_, i) => i !== at),
  };
}

/** A series (or pair) put before the one at `to`, in its color still. */
export const withSeriesAt = (
  { sheet, colors }: Colored,
  from: number,
  to: number,
  per = 1,
): Colored => ({
  sheet: acrossAll(sheet, (cells) => movedIn(cells, from * per, to * per, per)),
  colors: movedIn(colors, from, to),
});

/** Rows as series and series as rows. */
export const turnedSheet = ({ series, rows }: GraphSheet): GraphSheet => ({
  series: rows.map(({ name }) => name),
  rows: series.map((name, i) => ({ name, cells: rows.map((r) => r.cells[i]) })),
});

/** Colors as a graph's `colors` holds them: none where they are the palette's own, in turn. */
export const colorsText = (colors: readonly string[]): string =>
  colors.every((color, i) => color === GRAPH_PALETTE[i % GRAPH_PALETTE.length])
    ? ''
    : colors.join(' ');

/** Whether a block of cells is a whole table: its first row names what is under it. */
export const isWholeSheet = (block: readonly (readonly string[])[]) =>
  block.length > 1 &&
  (block[0]?.length ?? 0) > 1 &&
  (block[0][0].trim() === '' ||
    block[0].some((cell) => cell.trim() && cellNumber(cell, '\t') === null));
