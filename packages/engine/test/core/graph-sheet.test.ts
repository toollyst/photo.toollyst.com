import { describe, expect, it } from 'vitest';

import {
  type Colored,
  colorsText,
  GRAPH_PALETTE,
  graphColors,
  graphSheetOf,
  graphSheetText,
  isWholeSheet,
  parseGraphData,
  parseTable,
  turnedSheet,
  withCells,
  withoutRow,
  withoutSeries,
  withRow,
  withRowAt,
  withSeries,
  withSeriesAt,
} from '../../src/core/graph/graph-data';

const SHEET = ',2025,2026\nQ1,12,15\nQ2,18,21.50';
const roundTrip = (text: string) => graphSheetText(graphSheetOf(text));

describe('a sheet’s text', () => {
  it('has line breaks in quoted cells, and quotes that are only marks', () => {
    const words = '"one\ntwo ""three"""';
    expect(
      parseTable(`name,words\r\n"Kim, A",${words}\r\n\r\n24" screen,x\n`),
    ).toEqual([
      ['name', 'words'],
      ['Kim, A', 'one\ntwo "three"'],
      ['24" screen', 'x'],
    ]);
    expect(parseTable('a,b\n"never closed,c\n"d",e')).toEqual([
      ['a', 'b'],
      ['"never closed', 'c'],
      ['d', 'e'],
    ]);
  });

  it('starts as files do: with a mark, or a line that names the separator', () => {
    expect(parseTable('\uFEFFa;b\n1;2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseTable('sep=;\na;b,c\n1;2')).toEqual([
      ['a', 'b,c'],
      ['1', '2'],
    ]);
  });

  it('is read in no time however long', () => {
    const long = Array.from({ length: 100_000 }, (_, i) => `${i},"a, b",c`);
    const start = performance.now();
    expect(parseTable(long.join('\n'))).toHaveLength(100_000);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe('a graph’s data as a sheet', () => {
  it('says the same after it is read and written again', () => {
    for (const text of [
      SHEET,
      '3\n5\n8',
      'Sales\n3\n5',
      'name;A;B\nx;1;2',
      '\t"2025"\t"a ""b"""\n"1"\t1,234\t-2',
      '"";1',
    ]) {
      expect(parseGraphData(roundTrip(text)), text).toEqual(
        parseGraphData(text),
      );
      expect(roundTrip(roundTrip(text))).toBe(roundTrip(text));
    }
  });

  it('keeps years as names, and rows and series still empty', () => {
    const typed = withCells(
      withRow(graphSheetOf(SHEET), 2),
      { row: 2, column: -1 },
      [['2027']],
    );
    expect(parseGraphData(graphSheetText(typed)).labels).toEqual([
      'Q1',
      'Q2',
      '2027',
    ]);
    const empty = graphSheetText(withRow(graphSheetOf(SHEET), 1));
    expect(graphSheetOf(empty).rows).toHaveLength(3);
    expect(parseGraphData(empty).values[1]).toEqual([null, null]);
    const wide = withSeries({ sheet: graphSheetOf(SHEET), colors: [] }, 2);
    expect(graphSheetOf(graphSheetText(wide.sheet)).series).toHaveLength(3);
  });

  it('grows for what is pasted, and leaves the rest', () => {
    const block = parseTable('7\t8\t9\n4\t5\t6');
    const made = withCells(graphSheetOf(SHEET), { row: 1, column: 1 }, block);
    expect(made.series).toEqual(['2025', '2026', '', '']);
    expect(made.rows).toEqual([
      { name: 'Q1', cells: ['12', '15', '', ''] },
      { name: 'Q2', cells: ['18', '7', '8', '9'] },
      { name: '', cells: ['', '4', '5', '6'] },
    ]);
    // Over the names too.
    const named = withCells(graphSheetOf(SHEET), { row: -1, column: -1 }, [
      ['', 'A'],
      ['x', '1'],
    ]);
    expect(named.series).toEqual(['A', '2026']);
    expect(named.rows[0]).toEqual({ name: 'x', cells: ['1', '15'] });
    expect(isWholeSheet(parseTable(SHEET))).toBe(true);
    expect(isWholeSheet(block)).toBe(false);
  });

  it('a series keeps its color wherever it goes, and takes it along', () => {
    const now: Colored = {
      sheet: graphSheetOf(',A,B,C\n1,1,2,3'),
      colors: ['#111111', '#222222', '#333333'],
    };
    const moved = withSeriesAt(now, 0, 3);
    expect(moved.sheet.series).toEqual(['B', 'C', 'A']);
    expect(moved.sheet.rows[0].cells).toEqual(['2', '3', '1']);
    expect(moved.colors).toEqual(['#222222', '#333333', '#111111']);
    const less = withoutSeries(moved, 0);
    expect(less.sheet.series).toEqual(['C', 'A']);
    expect(less.colors).toEqual(['#333333', '#111111']);
    const more = withSeries(less, 1);
    expect(more.sheet.series).toEqual(['C', '', 'A']);
    expect(more.colors).toEqual(['#333333', GRAPH_PALETTE[0], '#111111']);
  });

  it('a scatter’s series are pairs of columns', () => {
    const now: Colored = {
      sheet: graphSheetOf(',a,b,c,d\n1,1,2,3,4'),
      colors: ['#111111', '#222222'],
    };
    const moved = withSeriesAt(now, 1, 0, 2);
    expect(moved.sheet.series).toEqual(['c', 'd', 'a', 'b']);
    expect(moved.colors).toEqual(['#222222', '#111111']);
    expect(withoutSeries(moved, 0, 2).sheet.rows[0].cells).toEqual(['1', '2']);
  });

  it('turns rows into series, moves and drops rows, one staying', () => {
    const turned = turnedSheet(graphSheetOf(SHEET));
    expect(turned.series).toEqual(['Q1', 'Q2']);
    expect(turned.rows[1]).toEqual({ name: '2026', cells: ['15', '21.50'] });
    expect(turnedSheet(turned)).toEqual(graphSheetOf(SHEET));
    const moved = withRowAt(graphSheetOf(SHEET), 1, 0);
    expect(moved.rows.map(({ name }) => name)).toEqual(['Q2', 'Q1']);
    const one = withoutRow(moved, 0);
    expect(withoutRow(one, 0)).toBe(one);
  });

  it('writes no colors where they are the palette’s', () => {
    expect(colorsText(graphColors('', 12))).toBe('');
    expect(colorsText(['#111111', GRAPH_PALETTE[1]])).toBe(
      `#111111 ${GRAPH_PALETTE[1]}`,
    );
  });
});
