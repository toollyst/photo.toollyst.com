import { describe, expect, it } from 'vitest';

import {
  axisTicks,
  cellNumber,
  fixedAxis,
  formatGraphNumber,
  GRAPH_PALETTE,
  graphColors,
  niceAxis,
  niceStep,
  parseGraphData,
  parseTable,
  stepDecimals,
} from '../../src/core/graph/graph-data';
import {
  estimateWidth,
  GRAPH_TYPES,
  type GraphItem,
  type GraphLabel,
  type GraphOptions,
  graphLayout,
} from '../../src/core/graph/graph-layout';
import type { PathData } from '../../src/core/path/vector-path';

const OPTIONS: GraphOptions = {
  type: 'column',
  colors: '',
  legend: 'none',
  labels: true,
  values: false,
  prefix: '',
  suffix: '',
  thousands: false,
  axis: { auto: true, min: 0, max: 100, divisions: 5 },
  grid: true,
  columnWidth: 100,
  clusterWidth: 100,
  lineWidth: 2,
  markers: true,
  connect: true,
  sort: 'none',
  wedgeNames: false,
  fontPx: 10,
  textColor: '#333333',
  gridColor: '#dddddd',
  background: 'transparent',
  outline: 'transparent',
  outlineWidth: 1,
};

const SIZE = { width: 400, height: 300 };

const layoutOf = (data: string, options: Partial<GraphOptions> = {}) =>
  graphLayout(parseGraphData(data), { ...OPTIONS, ...options }, SIZE);

/** A path's extent: its points' bounding box. */
function extent(path: PathData) {
  const points = path.flatMap((subpath) => subpath.points);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

const ofRole = (items: GraphItem[], role: GraphItem['role']) =>
  items.filter((item) => item.role === role);

describe('the data sheet', () => {
  it('reads series from the first row and categories from the first column', () => {
    const table = parseGraphData(',2025,2026\nQ1,12,15\nQ2,18,21');
    expect(table.series).toEqual(['2025', '2026']);
    expect(table.labels).toEqual(['Q1', 'Q2']);
    expect(table.values).toEqual([
      [12, 15],
      [18, 21],
    ]);
  });

  it('takes tabs, quotes for names, and empty cells as missing', () => {
    const table = parseGraphData(
      'Year\tSales\tCosts\n"2024"\t1,200\t\n"2025"\t1,500\t900',
    );
    expect(table.series).toEqual(['Sales', 'Costs']);
    expect(table.labels).toEqual(['2024', '2025']);
    expect(table.values).toEqual([
      [1200, null],
      [1500, 900],
    ]);
  });

  it('reads a sheet with no names: one series, rows unnamed', () => {
    const table = parseGraphData('5\n3\n8');
    expect(table.series).toEqual(['Series 1']);
    expect(table.labels).toEqual(['', '', '']);
    expect(table.values).toEqual([[5], [3], [8]]);
  });

  it('reads commas inside quotes and semicolon sheets', () => {
    expect(parseGraphData('a;b\n"x; y";2').labels).toEqual(['x; y']);
    expect(parseGraphData(',"North, east"\nA,3').series).toEqual([
      'North, east',
    ]);
  });

  it('reads numbers as people type them', () => {
    expect(cellNumber('−4.5')).toBe(-4.5);
    expect(cellNumber('12%')).toBe(12);
    expect(cellNumber('1 000')).toBe(1000);
    expect(cellNumber('1,234', '\t')).toBe(1234);
    expect(cellNumber('abc')).toBeNull();
    expect(cellNumber('')).toBeNull();
  });
});

describe('a sheet as rows of words', () => {
  it('reads tabs, commas or semicolons, and quotes as CSV has them', () => {
    expect(parseTable('a\tb\n1\t2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(
      parseTable('name,line\n"Smith, J","say ""hi"""\r\n\n x ; y'),
    ).toEqual([['name', 'line'], ['Smith, J', 'say "hi"'], ['x ; y']]);
    expect(parseTable('a;b')).toEqual([['a', 'b']]);
    expect(parseTable('  \n')).toEqual([]);
  });
});

describe('the value axis', () => {
  it('steps in round numbers from zero', () => {
    expect(niceAxis(3, 97, 5)).toEqual({ min: 0, max: 100, step: 20 });
    expect(niceAxis(-12, 30, 5)).toEqual({ min: -20, max: 30, step: 10 });
    expect(niceAxis(0, 0, 5)).toEqual({ min: 0, max: 1, step: 0.2 });
    expect(niceAxis(0, 9, 4)).toEqual({ min: 0, max: 10, step: 2.5 });
  });

  it('starts from the data when not from zero', () => {
    const axis = niceAxis(52, 87, 5, false);
    expect(axis.min).toBe(50);
    expect(axis.max).toBe(90);
  });

  it('picks the step from 1, 2, 2.5 and 5', () => {
    expect(niceStep(2.1)).toBe(2.5);
    expect(niceStep(0.031)).toBe(0.05);
    expect(niceStep(700)).toBe(1000);
  });

  it('is set by hand in equal divisions, or left calculated when it holds nothing', () => {
    expect(fixedAxis(0, 50, 4)).toEqual({ min: 0, max: 50, step: 12.5 });
    expect(fixedAxis(10, 10, 4)).toBeNull();
    expect(axisTicks({ min: 0, max: 1, step: 0.2 })).toEqual([
      0, 0.2, 0.4, 0.6, 0.8, 1,
    ]);
  });

  it('writes its marks with as many decimals as the step needs', () => {
    expect(stepDecimals(2.5)).toBe(1);
    expect(stepDecimals(20)).toBe(0);
    expect(formatGraphNumber(5, 1)).toBe('5.0');
    expect(formatGraphNumber(-0)).toBe('0');
  });
});

describe('series colors', () => {
  it('takes the hex colors given in turn, else the palette', () => {
    expect(graphColors('#ff0000, #00F', 3)).toEqual([
      '#ff0000',
      '#00f',
      '#ff0000',
    ]);
    expect(graphColors('', 2)).toEqual(GRAPH_PALETTE.slice(0, 2));
  });
});

describe('column graphs', () => {
  it('stand each value from zero, as tall as it is', () => {
    const layout = layoutOf(',A,B\nx,50,100\ny,25,-50');
    const { plot, axis } = layout;
    expect(axis).toEqual({ min: -50, max: 100, step: 50 });
    const columns = ofRole(layout.items, 'column').map((item) => ({
      ...extent(item.path),
      series: item.series,
      row: item.row,
    }));
    expect(columns).toHaveLength(4);
    const unit = plot.height / 150;
    const zero = plot.y + plot.height - 50 * unit;
    const [x50, x100, y25, yMinus50] = columns;
    expect(x50.bottom).toBeCloseTo(zero);
    expect(x50.bottom - x50.top).toBeCloseTo(50 * unit);
    expect(x100.top).toBeCloseTo(plot.y);
    expect(y25.bottom - y25.top).toBeCloseTo(25 * unit);
    // Negative: down from zero.
    expect(yMinus50.top).toBeCloseTo(zero);
    expect(yMinus50.bottom - yMinus50.top).toBeCloseTo(50 * unit);
    // Side by side in their category's half, A then B.
    expect(x50.left).toBeCloseTo(plot.x);
    expect(x100.left).toBeCloseTo(x50.right);
    expect(y25.left).toBeCloseTo(plot.x + plot.width / 2);
  });

  it('cluster and column widths leave room between them', () => {
    const layout = layoutOf(',A,B\nx,1,2', {
      clusterWidth: 80,
      columnWidth: 50,
    });
    const [a, b] = ofRole(layout.items, 'column').map((item) =>
      extent(item.path),
    );
    const slot = layout.plot.width;
    expect(a.right - a.left).toBeCloseTo((slot * 0.8 * 0.5) / 2);
    expect(a.left - layout.plot.x).toBeCloseTo(slot * 0.1 + (slot * 0.4) / 4);
    expect(b.left - a.left).toBeCloseTo(slot * 0.4);
  });

  it('stack each category, positives up and negatives down', () => {
    const layout = layoutOf(',A,B,C\nx,30,20,-10', { type: 'stacked-column' });
    expect(layout.axis).toEqual({ min: -20, max: 60, step: 20 });
    const [a, b, c] = ofRole(layout.items, 'column').map((item) =>
      extent(item.path),
    );
    const unit = layout.plot.height / 80;
    const zero = layout.plot.y + 60 * unit;
    expect(a.bottom).toBeCloseTo(zero);
    expect(b.bottom).toBeCloseTo(a.top);
    expect(b.top).toBeCloseTo(zero - 50 * unit);
    expect(c.top).toBeCloseTo(zero);
    expect(c.bottom).toBeCloseTo(zero + 10 * unit);
    // One column per category.
    expect(a.left).toBeCloseTo(b.left);
  });

  it('mark the value axis in words, with the prefix and suffix', () => {
    const layout = layoutOf(',A\nx,80', { prefix: '$', suffix: 'k' });
    const ticks = layout.labels.filter((label) => label.role === 'tick');
    expect(ticks.map((label) => label.text)).toEqual([
      '$0k',
      '$20k',
      '$40k',
      '$60k',
      '$80k',
    ]);
    expect(ticks.every((label) => label.align === 'right')).toBe(true);
    const names = layout.labels.filter((label) => label.role === 'category');
    expect(names.map((label) => label.text)).toEqual(['x']);
    expect(ofRole(layout.items, 'grid')).toHaveLength(4);
  });

  it('keep to the axis set by hand, cutting what runs past it', () => {
    const layout = layoutOf(',A\nx,150', {
      axis: { auto: false, min: 0, max: 100, divisions: 4 },
    });
    expect(layout.axis).toEqual({ min: 0, max: 100, step: 25 });
    const [column] = ofRole(layout.items, 'column').map((item) =>
      extent(item.path),
    );
    expect(column.top).toBeCloseTo(layout.plot.y);
  });

  it('write each value over its column', () => {
    const layout = layoutOf(',A\nx,7\ny,-3', { values: true });
    const values = layout.labels.filter((label) => label.role === 'value');
    expect(values.map((label) => [label.text, label.valign])).toEqual([
      ['7', 'bottom'],
      ['-3', 'top'],
    ]);
  });

  it('write a series’ values with the places typed in it', () => {
    const table = parseGraphData(',Cups,Cafés\nSep,16.0,2\nOct,15.25,3');
    expect(table.decimals).toEqual([2, 0]);
    const layout = graphLayout(table, { ...OPTIONS, values: true }, SIZE);
    expect(
      layout.labels
        .filter((label) => label.role === 'value')
        .map((label) => label.text),
    ).toEqual(['16.00', '2', '15.25', '3']);
  });

  it('write values inside stacked columns in a color that reads on them', () => {
    const layout = layoutOf(',A,B\nx,4,6', {
      type: 'stacked-column',
      values: true,
      colors: '#14203a #f3ece2',
    });
    expect(
      layout.labels
        .filter((label) => label.role === 'value')
        .map((label) => label.color),
    ).toEqual(['#ffffff', '#333333']);
  });
});

describe('bar graphs', () => {
  it('lay values across, categories down', () => {
    const layout = layoutOf(',A\nx,40\ny,80', { type: 'bar' });
    const [x, y] = ofRole(layout.items, 'column').map((item) =>
      extent(item.path),
    );
    expect(x.left).toBeCloseTo(layout.plot.x);
    expect(x.right - x.left).toBeCloseTo((layout.plot.width * 40) / 80);
    expect(y.right).toBeCloseTo(layout.plot.x + layout.plot.width);
    expect(y.top).toBeGreaterThan(x.bottom - 1e-9);
    const names = layout.labels.filter((label) => label.role === 'category');
    expect(names.map((label) => label.align)).toEqual(['right', 'right']);
  });

  it('stack across', () => {
    const layout = layoutOf(',A,B\nx,40,40', { type: 'stacked-bar' });
    const [a, b] = ofRole(layout.items, 'column').map((item) =>
      extent(item.path),
    );
    expect(b.left).toBeCloseTo(a.right);
    expect(b.right).toBeCloseTo(layout.plot.x + layout.plot.width);
  });
});

describe('line and area graphs', () => {
  it('draw a line per series through its points, broken where one is missing', () => {
    const layout = layoutOf(',A\na,1\nb,2\nc,\nd,3\ne,4', { type: 'line' });
    const [line] = ofRole(layout.items, 'line');
    expect(line.path).toHaveLength(2);
    expect(line.path.map((subpath) => subpath.points.length)).toEqual([2, 2]);
    expect(ofRole(layout.items, 'marker')).toHaveLength(4);
    expect(line.stroke?.join).toBe('round');
  });

  it('leave lines or markers out when asked', () => {
    const layout = layoutOf(',A\na,1\nb,2', {
      type: 'line',
      connect: false,
      markers: false,
    });
    expect(ofRole(layout.items, 'line')).toHaveLength(0);
    expect(ofRole(layout.items, 'marker')).toHaveLength(0);
  });

  it('stack areas, each over the one under it, edge to edge', () => {
    const layout = layoutOf(',A,B\na,10,10\nb,20,20', { type: 'area' });
    expect(layout.axis?.max).toBe(40);
    const [a, b] = ofRole(layout.items, 'area');
    const unit = layout.plot.height / 40;
    const bottom = layout.plot.y + layout.plot.height;
    const ea = extent(a.path);
    const eb = extent(b.path);
    expect(ea.left).toBeCloseTo(layout.plot.x);
    expect(ea.right).toBeCloseTo(layout.plot.x + layout.plot.width);
    expect(ea.bottom).toBeCloseTo(bottom);
    expect(ea.top).toBeCloseTo(bottom - 20 * unit);
    expect(eb.top).toBeCloseTo(bottom - 40 * unit);
    // B's lower edge is A's upper one.
    expect(eb.bottom).toBeCloseTo(bottom - 10 * unit);
  });
});

describe('scatter graphs', () => {
  it('put each row at its x and y, two columns per series', () => {
    const layout = layoutOf('x,y\n0,0\n10,100', { type: 'scatter' });
    const markers = ofRole(layout.items, 'marker').map((item) =>
      extent(item.path),
    );
    expect(markers).toHaveLength(2);
    const { plot } = layout;
    const middle = (e: ReturnType<typeof extent>) => ({
      x: (e.left + e.right) / 2,
      y: (e.top + e.bottom) / 2,
    });
    expect(middle(markers[0]).x).toBeCloseTo(plot.x);
    expect(middle(markers[0]).y).toBeCloseTo(plot.y + plot.height);
    expect(middle(markers[1]).x).toBeCloseTo(plot.x + plot.width);
    expect(middle(markers[1]).y).toBeCloseTo(plot.y);
    expect(ofRole(layout.items, 'line')).toHaveLength(0);
  });
});

describe('pie graphs', () => {
  it('cut a wedge per series from the top, clockwise, by its share', () => {
    const layout = layoutOf(',A,B,C\nx,1,1,2', { type: 'pie', labels: false });
    const wedges = ofRole(layout.items, 'wedge');
    expect(wedges).toHaveLength(3);
    const [a, b, c] = wedges.map((item) => item.path[0].points);
    const center = a[0];
    const r = Math.hypot(a[1].x - center.x, a[1].y - center.y);
    // A starts at the top and ends a quarter turn on, at the right.
    expect(a[1].x).toBeCloseTo(center.x);
    expect(a[1].y).toBeCloseTo(center.y - r);
    expect(a.at(-1)?.x).toBeCloseTo(center.x + r);
    expect(a.at(-1)?.y).toBeCloseTo(center.y);
    // B from there to the bottom, C the half back to the top.
    expect(b.at(-1)?.y).toBeCloseTo(center.y + r);
    expect(c.at(-1)?.x).toBeCloseTo(center.x);
    expect(c.at(-1)?.y).toBeCloseTo(center.y - r);
  });

  it('draw a pie per row, and leave out what is not more than zero', () => {
    const layout = layoutOf(',A,B\nx,1,0\ny,2,3\nz,0,0', { type: 'pie' });
    const wedges = ofRole(layout.items, 'wedge');
    expect(wedges.map((item) => item.row)).toEqual([0, 1, 1]);
    // x is all A: a whole circle.
    expect(wedges[0].path[0].points).toHaveLength(4);
    const names = layout.labels.filter((label) => label.role === 'category');
    expect(names.map((label) => label.text)).toEqual(['x', 'y']);
  });

  it('sort wedges largest first, and write their shares', () => {
    const layout = layoutOf(',A,B\nx,1,3', {
      type: 'pie',
      sort: 'all',
      values: true,
    });
    expect(ofRole(layout.items, 'wedge').map((item) => item.series)).toEqual([
      1, 0,
    ]);
    expect(
      layout.labels
        .filter((label) => label.role === 'value')
        .map((label) => label.text),
    ).toEqual(['75%', '25%']);
  });

  it('write in a color that reads on each wedge', () => {
    const layout = layoutOf(',A,B,C\nx,1,1,1', {
      type: 'pie',
      values: true,
      wedgeNames: true,
      textColor: '#2a1a12',
      colors: '#5b3a29 #e8d9c4 #2f6f6a',
    });
    expect(
      layout.labels
        .filter((label) => label.role === 'value')
        .map((label) => label.color),
    ).toEqual(['#ffffff', '#2a1a12', '#ffffff']);
    expect(
      layout.labels
        .filter((label) => label.role === 'wedge')
        .map((label) => label.color),
    ).toEqual(['#ffffff', '#2a1a12', '#ffffff']);
  });

  it('write the names in the wedges in place of a legend', () => {
    const layout = layoutOf(',A,B\nx,1,3', {
      type: 'pie',
      legend: 'right',
      wedgeNames: true,
    });
    expect(ofRole(layout.items, 'swatch')).toHaveLength(0);
    expect(
      layout.labels
        .filter((label) => label.role === 'wedge')
        .map((label) => label.text),
    ).toEqual(['A', 'B']);
  });
});

describe('radar graphs', () => {
  it('draw a spoke per category and a closed line per series out to its value', () => {
    const layout = layoutOf(',A\na,10\nb,5\nc,10\nd,5', { type: 'radar' });
    expect(layout.axis).toEqual({ min: 0, max: 10, step: 2 });
    const [line] = ofRole(layout.items, 'line');
    expect(line.path[0].closed).toBe(true);
    const points = line.path[0].points;
    const { plot } = layout;
    const cx = plot.x + plot.width / 2;
    const cy = plot.y + plot.height / 2;
    const r = plot.width / 2;
    expect(points[0].x).toBeCloseTo(cx);
    expect(points[0].y).toBeCloseTo(cy - r);
    expect(points[1].x).toBeCloseTo(cx + r / 2);
    expect(points[1].y).toBeCloseTo(cy);
    const names = layout.labels.filter((label) => label.role === 'category');
    expect(names.map((label) => [label.align, label.valign])).toEqual([
      ['center', 'bottom'],
      ['left', 'middle'],
      ['center', 'top'],
      ['right', 'middle'],
    ]);
  });
});

describe('the legend', () => {
  it('takes room beside the graph, a swatch per series', () => {
    const plain = layoutOf(',A,B\nx,1,2');
    const beside = layoutOf(',A,B\nx,1,2', { legend: 'right' });
    expect(beside.plot.width).toBeLessThan(plain.plot.width);
    const swatches = ofRole(beside.items, 'swatch');
    expect(swatches.map((item) => item.fill)).toEqual(
      GRAPH_PALETTE.slice(0, 2),
    );
    const words = beside.labels.filter((label) => label.role === 'legend');
    expect(words.map((label) => label.text)).toEqual(['A', 'B']);
    expect(words[0].x).toBeGreaterThan(beside.plot.x + beside.plot.width);
  });

  it('runs across the top, taking height', () => {
    const plain = layoutOf(',A,B\nx,1,2');
    const above = layoutOf(',A,B\nx,1,2', { legend: 'top' });
    expect(above.plot.y).toBeGreaterThan(plain.plot.y);
    const words = above.labels.filter((label) => label.role === 'legend');
    expect(words[0].y).toBeCloseTo(words[1].y);
  });
});

describe('an empty sheet', () => {
  it('draws only its background', () => {
    const layout = graphLayout(
      parseGraphData(''),
      { ...OPTIONS, background: '#ffffff' },
      SIZE,
    );
    expect(layout.items.map((item) => item.role)).toEqual(['background']);
    expect(layout.labels).toEqual([]);
  });
});

describe('words that stay clear', () => {
  const size = { width: 620, height: 400 };
  const boxOf = ({ text, x, y, px, align, valign }: GraphLabel) => {
    const width = estimateWidth(text, px);
    return {
      left: x - (align === 'left' ? 0 : align === 'right' ? width : width / 2),
      right: x + (align === 'right' ? 0 : align === 'left' ? width : width / 2),
      // As far as letters reach, an eighth in from the line they stand in.
      top:
        y - (valign === 'top' ? 0 : valign === 'bottom' ? px : px / 2) + px / 8,
      bottom:
        y + (valign === 'bottom' ? 0 : valign === 'top' ? px : px / 2) - px / 8,
    };
  };
  const over = (a: GraphLabel, b: GraphLabel) => {
    const [p, q] = [boxOf(a), boxOf(b)];
    return (
      Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5 &&
      Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 0.5
    );
  };
  const SHEETS = {
    few: ',Coffee,Tea\nJan,1200,850\nFeb,1810,930\nMar,1450,1240\nApr,2260,1380',
    many: `,A,B,C\n${Array.from({ length: 40 }, (_, i) => `Day ${i},${1000 + ((i * 37) % 90)},${900 + ((i * 53) % 70)},${1100 + i}`).join('\n')}`,
    korean:
      ',커피와 음료,간단한 식사,선물\n일월,45,25,3\n이월,50,18,2\n삼월,38,40,1',
  };
  for (const [name, sheet] of Object.entries(SHEETS)) {
    for (const type of GRAPH_TYPES) {
      if (type === 'scatter' || (type === 'pie' && name === 'many')) continue;
      it(`${type}, ${name}: none over another, none past the edge`, () => {
        const { labels } = graphLayout(
          parseGraphData(sheet),
          {
            ...OPTIONS,
            type,
            values: true,
            thousands: true,
            legend: 'ends',
            background: '#ffffff',
            fontPx: 16,
            lineWidth: 3,
          },
          size,
        );
        for (const label of labels) {
          const { left, right, top, bottom } = boxOf(label);
          expect([left > 0, right < 620, top > 0, bottom < 400]).toEqual([
            true,
            true,
            true,
            true,
          ]);
        }
        // A radar's numbers stand on its spokes, where its lines cross.
        const apart = labels.filter(
          ({ role }) => type !== 'radar' || role !== 'value',
        );
        const crossed = apart.flatMap((a, i) =>
          apart
            .slice(i + 1)
            .filter((b) => over(a, b))
            .map((b) => `${a.text}/${b.text}`),
        );
        expect(crossed).toEqual([]);
      });
    }
  }

  it('writes thousands apart, and decimals as they are', () => {
    expect(formatGraphNumber(1234567.5, 1, true)).toBe('1,234,567.5');
    expect(formatGraphNumber(-1200, undefined, true)).toBe('-1,200');
    expect(formatGraphNumber(999, undefined, true)).toBe('999');
  });

  it('names lines at their ends in their colors, apart', () => {
    const { labels } = graphLayout(
      parseGraphData(',A,B,C\n1,5,6,7\n2,10,10.1,10.2'),
      { ...OPTIONS, type: 'line', legend: 'ends', fontPx: 16 },
      size,
    );
    const names = labels.filter(({ role }) => role === 'legend');
    expect(names.map(({ text }) => text)).toEqual(['C', 'B', 'A']);
    expect(names.map(({ color }) => color)).toEqual(
      graphColors('', 3).reverse(),
    );
    expect(names[1].y - names[0].y).toBeGreaterThan(16);
  });
});
