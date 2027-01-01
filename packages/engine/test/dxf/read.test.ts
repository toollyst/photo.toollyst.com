import { describe, expect, test } from 'vitest';

import { pathExtent } from '../../src/core/path/vector-path';
import { readDxf } from '../../src/dxf/read';
import type { SvgItem } from '../../src/svg/import/read';

/*
 * DXF drawings written here as AutoCAD writes them: a code on a line, its
 * value on the next.
 */

type Pair = [number, string | number];
const write = (pairs: Pair[]) =>
  new TextEncoder().encode(
    pairs.map(([code, value]) => `${code}\r\n${value}\r\n`).join(''),
  );
const section = (name: string, pairs: Pair[]): Pair[] => [
  [0, 'SECTION'],
  [2, name],
  ...pairs,
  [0, 'ENDSEC'],
];
const drawing = (
  entities: Pair[],
  {
    unit = 4,
    tables = [],
    blocks = [],
    header = [],
  }: {
    unit?: number | null;
    tables?: Pair[];
    blocks?: Pair[];
    header?: Pair[];
  } = {},
) =>
  write([
    ...section('HEADER', [
      [9, '$ACADVER'],
      [1, 'AC1027'],
      ...(unit === null
        ? []
        : ([
            [9, '$INSUNITS'],
            [70, unit],
          ] as Pair[])),
      ...header,
    ]),
    ...section('TABLES', tables),
    ...section('BLOCKS', blocks),
    ...section('ENTITIES', entities),
    [0, 'EOF'],
  ]);
const line = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  more: Pair[] = [],
): Pair[] => [
  [0, 'LINE'],
  [8, '0'],
  ...more,
  [10, x1],
  [20, y1],
  [11, x2],
  [21, y2],
];
const items = (made: ReturnType<typeof readDxf>) =>
  made.groups.flatMap(({ items: each }) => each as SvgItem[]);
const paths = (made: ReturnType<typeof readDxf>) =>
  items(made).flatMap((item) => (item.type === 'path' ? [item] : []));
/** A hundred millimetres in the drawing's pixels. */
const long = (made: ReturnType<typeof readDxf>) => (100 / 25.4) * made.ppi;

describe('a DXF drawing', () => {
  test('is as large as it is, in its unit', () => {
    const mm = readDxf(drawing(line(0, 0, 100, 0)));
    expect(mm).toMatchObject({ unit: 'mm', guessed: false, ppi: 300 });
    expect(pathExtent(paths(mm)[0].path).width).toBeCloseTo(long(mm));
    const inches = readDxf(drawing(line(0, 0, 10, 0), { unit: 1 }));
    expect(pathExtent(paths(inches)[0].path).width).toBeCloseTo(3000);
    // A house: smaller than it would be, and its resolution says by how much.
    const house = readDxf(drawing(line(0, 0, 12, 0), { unit: 6 }));
    expect(house.width).toBeCloseTo(6000);
    expect(pathExtent(paths(house)[0].path).width).toBeCloseTo(
      (12_000 / 25.4) * house.ppi,
    );
    expect(readDxf(drawing(line(0, 0, 1, 0), { unit: null }))).toMatchObject({
      unit: 'mm',
      guessed: true,
    });
  });

  test('has up as up, and arcs by their turn and their bulge', () => {
    const made = readDxf(
      drawing([
        [0, 'ARC'],
        [8, '0'],
        [10, 0],
        [20, 0],
        [40, 10],
        [50, 0],
        [51, 90],
        [0, 'LWPOLYLINE'],
        [8, '0'],
        [90, 2],
        [70, 0],
        [10, 20],
        [20, 0],
        [42, 1],
        [10, 40],
        [20, 0],
      ]),
    );
    const k = made.ppi / 25.4;
    const [arc, half] = paths(made).map(({ path }) => pathExtent(path));
    // A quarter of a circle up and to the right.
    expect(arc.width).toBeCloseTo(10 * k, 1);
    expect(arc.height).toBeCloseTo(10 * k, 1);
    // A bulge of one is half a circle, and goes round to the right of the way: down.
    expect(half.height).toBeCloseTo(10 * k, 1);
    expect(half.y).toBeCloseTo(arc.y + arc.height, 1);
  });

  test('has its layers, by name, with their colors, weights and dashes', () => {
    const made = readDxf(
      drawing(
        [
          ...line(0, 0, 100, 0).map(
            (pair): Pair => (pair[0] === 8 ? [8, 'Wände'] : pair),
          ),
          ...line(0, 10, 100, 10, [[62, 5]]),
          ...line(0, 20, 100, 20, [[420, 0x123456]]),
          ...line(0, 30, 100, 30).map(
            (pair): Pair => (pair[0] === 8 ? [8, 'Off'] : pair),
          ),
        ],
        {
          tables: [
            [0, 'LTYPE'],
            [2, 'DASHED'],
            [49, 5],
            [49, -2.5],
            [0, 'LAYER'],
            [2, 'Wände'],
            [70, 0],
            [62, 1],
            [6, 'DASHED'],
            [370, 50],
            [0, 'LAYER'],
            [2, 'Off'],
            [70, 0],
            [62, -3],
          ],
        },
      ),
    );
    expect(made.groups.map(({ name }) => name)).toEqual(['Wände', '0']);
    const [walls, blue, own] = paths(made);
    const k = made.ppi / 25.4;
    expect(walls.stroke).toMatchObject({ color: '#ff0000' });
    expect(walls.strokeWidth).toBeCloseTo(0.5 * k);
    expect(walls.dashes.map((dash) => dash / k)).toEqual([
      expect.closeTo(5),
      expect.closeTo(2.5),
    ]);
    expect(blue.stroke).toMatchObject({ color: '#0000ff' });
    expect(own.stroke).toMatchObject({ color: '#123456' });
    expect(made.skipped).toEqual(['layers that are turned off']);
  });

  test('puts its blocks where they are put, turned, mirrored and in rows', () => {
    const made = readDxf(
      drawing(
        [
          ...line(0, 0, 100, 50),
          [0, 'INSERT'],
          [8, '0'],
          [2, 'Chair'],
          [62, 3],
          [10, 50],
          [20, 20],
          [41, 2],
          [42, -1],
          [50, 90],
          [70, 2],
          [44, 7],
        ],
        {
          blocks: [
            [0, 'BLOCK'],
            [2, 'CHAIR'],
            [10, 1],
            [20, 0],
            ...line(1, 0, 4, 0, [[62, 0]]),
            [0, 'ENDBLK'],
          ],
        },
      ),
    );
    const [frame, first, second] = paths(made);
    const k = made.ppi / 25.4;
    const zero = pathExtent(frame.path);
    const at = ({ path }: typeof frame) =>
      path[0].points.map(({ x, y }) => [
        Math.round((x - zero.x) / k),
        Math.round((zero.y + zero.height - y) / k),
      ]);
    expect(at(first)).toEqual([
      [50, 20],
      [50, 26],
    ]);
    // The next column is along the block's own way: up.
    expect(at(second)).toEqual([
      [50, 27],
      [50, 33],
    ]);
    expect(first.stroke).toMatchObject({ color: '#00ff00' });
  });

  test('fills what is hatched, its holes left, or lines it inside its edge', () => {
    const square = (x: number, size: number): Pair[] => [
      [92, 2],
      [72, 0],
      [73, 1],
      [93, 4],
      [10, x],
      [20, x],
      [10, x + size],
      [20, x],
      [10, x + size],
      [20, x + size],
      [10, x],
      [20, x + size],
      [97, 0],
    ];
    const made = readDxf(
      drawing([
        [0, 'HATCH'],
        [8, '0'],
        [62, 1],
        [2, 'SOLID'],
        [70, 1],
        [91, 2],
        ...square(0, 30),
        ...square(10, 10),
        [75, 0],
        [0, 'HATCH'],
        [8, '0'],
        [2, 'LINES'],
        [70, 0],
        [91, 1],
        ...square(40, 10),
        [75, 0],
        [76, 1],
        [78, 1],
        [53, 0],
        [43, 0],
        [44, 0],
        [45, 0],
        [46, 2.5],
        [79, 0],
      ]),
    );
    const [solid, lined] = paths(made);
    expect(solid).toMatchObject({
      fill: { color: '#ff0000' },
      fillRule: 'evenodd',
      stroke: null,
    });
    expect(solid.path).toHaveLength(2);
    expect(lined.clip).toHaveLength(1);
    // From 40 to 50 every 2.5.
    expect(lined.path).toHaveLength(5);
  });

  test('writes its words where they stand, by their signs', () => {
    const made = readDxf(
      drawing([
        ...line(0, 0, 100, 100),
        [0, 'TEXT'],
        [8, '0'],
        [10, 10],
        [20, 10],
        [40, 5],
        [1, '%%c20 거실 \\U+00B1'],
        [50, 90],
        [0, 'MTEXT'],
        [8, '0'],
        [10, 50],
        [20, 90],
        [40, 5],
        [71, 2],
        [3, '{\\fArial|b0;\\C1;One} '],
        [1, 'line\\P\\S1/2; two'],
      ]),
    );
    const [one, many] = items(made).flatMap((item) =>
      item.type === 'text' ? [item] : [],
    );
    expect(one).toMatchObject({ text: 'Ø20 거실 ±', anchor: 'start' });
    expect(one.angle).toBeCloseTo(-Math.PI / 2);
    expect(many).toMatchObject({ text: 'One line\n1/2 two', anchor: 'middle' });
    // A capital is as tall as it says.
    expect(one.size * 0.716).toBeCloseTo((5 * made.ppi) / 25.4);
  });

  test('a curve goes where its knots and points say', () => {
    const made = readDxf(
      drawing([
        [0, 'SPLINE'],
        [8, '0'],
        [70, 8],
        [71, 2],
        ...[0, 0, 0, 1, 1, 1].map((knot): Pair => [40, knot]),
        // A quarter of a circle, weighted.
        ...[1, Math.SQRT1_2, 1].map((weight): Pair => [41, weight]),
        ...[
          [10, 0],
          [10, 10],
          [0, 10],
        ].flatMap(([x, y]): Pair[] => [
          [10, x],
          [20, y],
        ]),
      ]),
    );
    const k = made.ppi / 25.4;
    const [{ path }] = paths(made);
    const box = pathExtent(path);
    const middle = { x: box.x, y: box.y + box.height };
    for (const { x, y } of path[0].points) {
      expect(Math.hypot(x - middle.x, y - middle.y) / k).toBeCloseTo(10, 3);
    }
  });

  test('of thousands of lines is a path for each look', () => {
    const made = readDxf(
      drawing(
        Array.from({ length: 5000 }, (_, i) =>
          line(i, 0, i, 10, [[62, 1 + (i % 2)]]),
        ).flat(),
      ),
    );
    expect(paths(made)).toHaveLength(2);
    expect(paths(made)[0].path).toHaveLength(2500);
  });

  test('says what is no drawing, and one with nothing in it', () => {
    expect(() => readDxf(new TextEncoder().encode('<svg></svg>'))).toThrow(
      'not a DXF',
    );
    expect(() => readDxf(drawing([]))).toThrow('nothing drawn');
  });
});
