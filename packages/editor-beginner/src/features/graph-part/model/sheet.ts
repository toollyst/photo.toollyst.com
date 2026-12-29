import { editStepProps, type Step } from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import {
  colorsText,
  GRAPH_PALETTE,
  type GraphSheet,
  type GraphType,
  graphColors,
  graphSheetOf,
  graphSheetText,
  isWholeSheet,
  parseTable,
  type SheetPlace,
  turnedSheet,
  valuesOf,
  withCells,
  withoutRow,
  withoutSeries,
  withRow,
  withRowAt,
  withSeries,
  withSeriesAt,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { create } from 'zustand';

/*
 * A graph's numbers as a sheet of cells. The layer keeps them as the text a
 * spreadsheet copies; a hand reads and changes cells, and each series keeps
 * its color wherever it goes.
 */

export const GRAPH_TOOL = 'layer:graph';

/** The sheet opened large, over the stage: of which layer. */
export const useLargeSheet = create<{ of: string | null }>(() => ({
  of: null,
}));
export const openLarge = (of: string | null) => useLargeSheet.setState({ of });

/** What a text was last written from: as typed, a space at the end and all. */
let written: { text: string; sheet: GraphSheet } | null = null;

const sheetOf = (text: string): GraphSheet => {
  if (written?.text !== text) written = { text, sheet: graphSheetOf(text) };
  return written.sheet;
};

export type Graph = {
  type: GraphType;
  sheet: GraphSheet;
  /** One for each series, or for each two columns of a scatter. */
  colors: string[];
  /** Columns a series: two in a scatter, x and y. */
  per: number;
};

export function graphOf(step: Step): Graph {
  const tool = getTool(step.toolId);
  const values = tool ? valuesOf(tool, step) : step.values;
  const type = String(values.graph) as GraphType;
  const sheet = sheetOf(String(values.data ?? ''));
  const per = type === 'scatter' && sheet.series.length > 1 ? 2 : 1;
  return {
    type,
    sheet,
    per,
    colors: graphColors(
      String(values.colors ?? ''),
      Math.ceil(sheet.series.length / per),
    ),
  };
}

type Put = { label: string; key?: string };

/** Puts a sheet, and its series' colors, in the layer. */
function put(
  photoId: string,
  stepId: string,
  { sheet, colors }: { sheet: GraphSheet; colors: readonly string[] },
  { label, key }: Put,
) {
  const text = graphSheetText(sheet);
  written = { text, sheet };
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = editStepProps(photo, stepId, [
      ['layer.data', text],
      ['layer.colors', colorsText(colors)],
    ]);
    return edit && { ...edit, label, key, live: !!key };
  });
}

/** The graph as it is when a hand changes it, not as it was drawn. */
const now = (photoId: string, stepId: string): Graph | null => {
  const photo: Photo | undefined = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find(({ id }) => id === stepId);
  return step ? graphOf(step) : null;
};

/** The colors of a sheet grown wider: those there are, then ones no other has. */
function grown(colors: readonly string[], count: number): string[] {
  const all = [...colors];
  while (all.length < count) {
    all.push(
      GRAPH_PALETTE.find((each) => !all.includes(each)) ??
        GRAPH_PALETTE[all.length % GRAPH_PALETTE.length],
    );
  }
  return all;
}

/** Cells typed or pasted from a place on; `key`: typing in one is one undo. */
export function putCells(
  photoId: string,
  stepId: string,
  place: SheetPlace,
  block: readonly (readonly string[])[],
  key?: string,
) {
  const graph = now(photoId, stepId);
  if (!graph) return;
  const sheet = withCells(graph.sheet, place, block);
  const colors = grown(
    graph.colors,
    Math.ceil(sheet.series.length / graph.per),
  );
  put(photoId, stepId, { sheet, colors }, { label: 'Graph data', key });
}

/** What a spreadsheet copied, put where the hand is; a whole table with its names takes the sheet's place. */
export function pasteCells(
  photoId: string,
  stepId: string,
  place: SheetPlace,
  text: string,
) {
  const block = parseTable(text);
  const graph = now(photoId, stepId);
  if (!graph || !block.length) return;
  if (place.row <= 0 && place.column <= 0 && isWholeSheet(block)) {
    const sheet = graphSheetOf(text);
    const count = Math.ceil(sheet.series.length / graph.per);
    const colors = grown(graph.colors, count).slice(0, count);
    put(photoId, stepId, { sheet, colors }, { label: 'Graph data' });
    return;
  }
  putCells(photoId, stepId, place, block);
}

export type SheetAct =
  | 'row-above'
  | 'row-below'
  | 'row-up'
  | 'row-down'
  | 'row-out'
  | 'series-before'
  | 'series-after'
  | 'series-left'
  | 'series-right'
  | 'series-out'
  | 'turn';

/** Which of the acts there is something to do for, at a place. */
export function canAct(
  { sheet, per, colors }: Graph,
  act: SheetAct,
  { row, column }: SheetPlace,
): boolean {
  const rows = sheet.rows.length;
  const series = Math.floor(column / per);
  const onRow = row >= 0 && row < rows;
  const onSeries = column >= 0 && column < sheet.series.length;
  switch (act) {
    case 'row-above':
    case 'row-below':
      return onRow;
    case 'row-up':
      return onRow && row > 0;
    case 'row-down':
      return onRow && row < rows - 1;
    case 'row-out':
      return onRow && rows > 1;
    case 'series-before':
    case 'series-after':
      return onSeries;
    case 'series-left':
      return onSeries && series > 0;
    case 'series-right':
      return onSeries && series < colors.length - 1;
    case 'series-out':
      return onSeries && colors.length > 1;
    case 'turn':
      return per === 1;
  }
}

const LABELS: Readonly<Record<SheetAct, string>> = {
  'row-above': 'Add a row',
  'row-below': 'Add a row',
  'row-up': 'Move a row',
  'row-down': 'Move a row',
  'row-out': 'Delete a row',
  'series-before': 'Add a series',
  'series-after': 'Add a series',
  'series-left': 'Move a series',
  'series-right': 'Move a series',
  'series-out': 'Delete a series',
  turn: 'Turn rows into series',
};

/** Changes the rows or the series where the hand is; where the hand is after. */
export function actOnSheet(
  photoId: string,
  stepId: string,
  act: SheetAct,
  place: SheetPlace,
): SheetPlace {
  const graph = now(photoId, stepId);
  if (!graph || !canAct(graph, act, place)) return place;
  const { sheet, colors, per } = graph;
  const { row, column } = place;
  const series = Math.floor(column / per);
  const all = { sheet, colors };
  const [next, after] = ((): [typeof all, SheetPlace] => {
    switch (act) {
      case 'row-above':
        return [{ ...all, sheet: withRow(sheet, row) }, place];
      case 'row-below':
        return [
          { ...all, sheet: withRow(sheet, row + 1) },
          { row: row + 1, column },
        ];
      case 'row-up':
        return [
          { ...all, sheet: withRowAt(sheet, row, row - 1) },
          { row: row - 1, column },
        ];
      case 'row-down':
        return [
          { ...all, sheet: withRowAt(sheet, row, row + 2) },
          { row: row + 1, column },
        ];
      case 'row-out':
        return [
          { ...all, sheet: withoutRow(sheet, row) },
          { row: Math.min(row, sheet.rows.length - 2), column },
        ];
      case 'series-before':
        return [withSeries(all, series, per), place];
      case 'series-after':
        return [
          withSeries(all, series + 1, per),
          { row, column: column + per },
        ];
      case 'series-left':
        return [
          withSeriesAt(all, series, series - 1, per),
          { row, column: column - per },
        ];
      case 'series-right':
        return [
          withSeriesAt(all, series, series + 2, per),
          { row, column: column + per },
        ];
      case 'series-out':
        return [
          withoutSeries(all, series, per),
          { row, column: Math.min(column, (colors.length - 1) * per - 1) },
        ];
      case 'turn': {
        const turned = turnedSheet(sheet);
        return [
          { sheet: turned, colors: grown([], turned.series.length) },
          { row: column, column: row },
        ];
      }
    }
  })();
  put(photoId, stepId, next, { label: LABELS[act] });
  return after;
}

/** Another color for one series. */
export function putSeriesColor(
  photoId: string,
  stepId: string,
  series: number,
  color: string,
) {
  const graph = now(photoId, stepId);
  if (!graph) return;
  const colors = graph.colors.map((each, i) => (i === series ? color : each));
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = editStepProps(photo, stepId, [
      ['layer.colors', colorsText(colors)],
    ]);
    return (
      edit && {
        ...edit,
        label: 'Series color',
        key: `series-color:${stepId}:${series}`,
        live: true,
      }
    );
  });
}

export const putGraphType = (
  photoId: string,
  stepId: string,
  type: GraphType,
) =>
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = editStepProps(photo, stepId, [['layer.graph', type]]);
    return edit && { ...edit, label: 'Graph type', key: undefined };
  });
