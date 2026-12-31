import { describe, expect, it } from 'vitest';

import {
  flatColorMesh,
  getLayerSpec,
  identityWarp,
  normalizeArea,
  normalizeColorMesh,
  normalizeEffects,
  normalizeInstanceOverrides,
  normalizeLivePaints,
  normalizePath,
  normalizeRuns,
  normalizeSymbols,
  normalizeValue,
  normalizeWarp,
  prop,
  resizeTarget,
  scaleEffects,
  warpCells,
} from '../../src';
import { normalizeAreaShape } from '../../src/core/area/area';
import { transformArea } from '../../src/core/area/area-transform';
import { parseGraphData } from '../../src/core/graph/graph-data';
import { meshTriangles } from '../../src/core/paint/gradient-mesh';
import { patternTiles, scatterCopies } from '../../src/core/path/path-brushes';
import { repeatMaps } from '../../src/core/path/repeat';
import { normalizeStroke } from '../../src/core/path/stroke';
import { normalizeWidthPoints } from '../../src/core/path/variable-stroke';
import { MAX_DURATION, normalizeTracks } from '../../src/core/timeline';
import { layerSchema } from '../../src/layers/define';

type CpuUsage = { user: number; system: number };
const host = globalThis as { process?: { cpuUsage?: () => CpuUsage } };

/** This process's CPU time so far, in ms; the wall clock where there is none. */
function cpuNow(): number {
  const usage = host.process?.cpuUsage?.();
  return usage ? (usage.user + usage.system) / 1000 : performance.now();
}

/*
 * Photoshop, Illustrator and Lightroom are the floor (AGENTS.md, RT-139).
 * None of these has a count limit there, so none has one here: each is
 * tried past the cap it had.
 */

describe('counts with no limit', () => {
  it('keeps every live effect of an outline (was 16)', () => {
    const many = Array.from({ length: 40 }, () => ({
      type: 'roughen',
      size: 1,
    }));
    expect(normalizeEffects(many)).toHaveLength(40);
  });

  it('keeps every part an instance changes, and every value (were 64 and 64)', () => {
    const values = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [`value${i}`, i]),
    );
    const words = 'a'.repeat(50_000);
    const parts = Array.from({ length: 500 }, (_, i) => ({
      id: `step-${i}`,
      values: { ...values, text: words },
    }));
    const kept = normalizeInstanceOverrides(parts);
    expect(kept).toHaveLength(500);
    expect(Object.keys(kept[0].values)).toHaveLength(101);
    expect(kept[0].values.text).toBe(words);
  });

  it('reads every row and series of graph data (were 100 and 24)', () => {
    const series = 30;
    const header = ['', ...Array.from({ length: series }, (_, i) => `S${i}`)];
    const rows = Array.from({ length: 10_000 }, (_, r) =>
      [`row ${r}`, ...Array.from({ length: series }, (_, i) => r + i)].join(
        ',',
      ),
    );
    const table = parseGraphData([header.join(','), ...rows].join('\n'));
    expect(table.series).toHaveLength(series);
    expect(table.values).toHaveLength(10_000);
    expect(table.values.at(-1)?.at(-1)).toBe(9_999 + series - 1);
  }, 120_000);

  it('keeps a gradient mesh of any size, drawn in bounded triangles (was 16 × 16)', () => {
    const big = flatColorMesh(60, 40, '#336699');
    const kept = normalizeColorMesh(big);
    expect(kept).toMatchObject({ columns: 60, rows: 40 });
    const huge = normalizeColorMesh(flatColorMesh(800, 800, '#336699'));
    expect(huge?.columns).toBe(800);
    // Every point is a vertex, each cell its two triangles.
    const cut = meshTriangles(huge as NonNullable<typeof huge>, 4000, 4000);
    expect(cut.positions.length / 2).toBe(800 * 800);
    expect(cut.indices.length / 3).toBe(799 * 799 * 2);
  }, 120_000);

  it('keeps a warp mesh past Photoshop’s 50 × 50, drawn finer as it grows (was 8 × 8)', () => {
    const bent = identityWarp(60, 60);
    bent.points[bent.points.length / 2] += 0.01;
    const kept = normalizeWarp(bent);
    expect(kept).toMatchObject({ columns: 60, rows: 60 });
    expect(warpCells(identityWarp(4, 4))).toBe(16);
    expect(warpCells(identityWarp(50, 50))).toBe(98);
    expect(warpCells(identityWarp(2000, 2))).toBe(512);
  });

  it('keeps every styled run of a text, past 10,000 characters, in time with them (was 200)', () => {
    const runs = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        start: i * 10,
        end: i * 10 + 5,
        weight: 900,
      }));
    expect(normalizeRuns(runs(5_000))).toHaveLength(5_000);
    expect(normalizeRuns(runs(5_000)).at(-1)).toMatchObject({
      start: 49_990,
      end: 49_995,
    });
    // CPU time, the least of three: a busy machine hardly moves it.
    const time = (n: number) => {
      const given = runs(n);
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 3; i++) {
        const before = cpuNow();
        normalizeRuns(given);
        best = Math.min(best, cpuNow() - before);
      }
      return best;
    };
    // Ten times the runs, about ten times as long (a hundred if quadratic).
    expect(time(20_000)).toBeLessThan(Math.max(time(2_000), 25) * 40);
  }, 120_000);

  it('keeps every threaded box of a text (was 20)', () => {
    const spec = getLayerSpec('text')?.props.frames;
    const box = { x: 0, y: 0, width: 0.1, height: 0.1, rotation: 0 };
    const boxes = Array.from({ length: 60 }, () => box);
    expect(spec && normalizeValue(spec, boxes)).toHaveLength(60);
  });

  it('keeps every symbol, width point and Live Paint color (were 1000, 32 and 2000)', () => {
    const symbols = Array.from({ length: 3_000 }, (_, i) => ({
      x: (i % 100) / 100,
      y: i / 3_000,
      size: 10,
    }));
    expect(normalizeSymbols(symbols)).toHaveLength(3_000);
    const widths = Array.from({ length: 100 }, (_, i) => ({
      at: i,
      width: 100,
    }));
    expect(normalizeWidthPoints(widths)).toHaveLength(100);
    const paints = Array.from({ length: 5_000 }, (_, i) => ({
      x: (i % 100) / 100,
      y: i / 5_000,
      color: '#ff0000',
    }));
    expect(normalizeLivePaints(paints, false)).toHaveLength(5_000);
  });

  it('keeps every track and key of a timeline, an hour long (were 100, 100 and 10 minutes)', () => {
    const keys = Array.from({ length: 500 }, (_, i) => ({
      t: i * 7,
      value: i,
    }));
    const tracks = Array.from({ length: 300 }, (_, i) => ({
      id: `layer-${i}`,
      end: 3_600,
      keys: { opacity: keys },
    }));
    const kept = normalizeTracks(tracks);
    expect(kept).toHaveLength(300);
    expect(kept[0].keys?.opacity).toHaveLength(500);
    expect(kept[0].end).toBe(3_600);
    expect(MAX_DURATION).toBeGreaterThanOrEqual(3_600);
  });

  it('keeps every part and change of a selection (were 40 and 20)', () => {
    const rect = (i: number) => ({
      op: 'add',
      shape: {
        kind: 'rect',
        rect: { x: (i % 10) / 10, y: i / 100, width: 0.05, height: 0.005 },
      },
    });
    const area = normalizeArea({
      parts: Array.from({ length: 100 }, (_, i) => rect(i)),
      modify: Array.from({ length: 50 }, () => ({ kind: 'expand', amount: 1 })),
    });
    expect(area?.parts).toHaveLength(100);
    expect(area?.modify).toHaveLength(50);
  });

  it('keeps every point and subpath of a path, past Illustrator’s 32,000 (were 16,000 and 1000)', () => {
    const ring = (i: number) => ({
      closed: true,
      points: Array.from({ length: 20 }, (_, k) => ({
        x: (i % 50) / 50 + Math.cos(k) / 200,
        y: Math.floor(i / 50) / 50 + Math.sin(k) / 200,
      })),
    });
    const many = normalizePath(
      Array.from({ length: 5_000 }, (_, i) => ring(i)),
    );
    expect(many).toHaveLength(5_000);
    const long = normalizePath([
      {
        closed: false,
        points: Array.from({ length: 100_000 }, (_, k) => ({
          x: k / 100_000,
          y: 0.5,
        })),
      },
    ]);
    expect(long?.[0].points).toHaveLength(100_000);
  });
});

describe('brush strokes and path brushes (no limit; were 300 strokes, 4000 points, 1000 copies)', () => {
  const stroke = (i: number) => ({
    erase: false,
    size: 1,
    points: [(i % 100) / 100, Math.floor(i / 100) / 100, 0.5, 0.5],
  });

  it('keeps every stroke of a layer, the first too (was 300, the oldest dropped)', () => {
    const spec = getLayerSpec('paint')?.props.strokes;
    const strokes = Array.from({ length: 2_000 }, (_, i) => stroke(i));
    const kept =
      spec && (normalizeValue(spec, strokes) as { points: number[] }[]);
    expect(kept).toHaveLength(2_000);
    expect(kept?.[0].points).toEqual(stroke(0).points);
    for (const kind of ['clone', 'heal', 'dodge', 'liquify']) {
      const each = getLayerSpec(kind)?.props.strokes;
      expect(each && normalizeValue(each, strokes)).toHaveLength(2_000);
    }
    const paint = getLayerSpec('paint');
    const mask = paint && layerSchema(paint).maskStrokes;
    expect(mask && normalizeValue(mask, strokes)).toHaveLength(2_000);
  });

  it('keeps every point of a stroke (was 4000)', () => {
    const points = Array.from({ length: 20_000 }, (_, k) => [
      k / 20_000,
      0.5 + Math.sin(k / 100) / 4,
    ]).flat();
    const kept = normalizeStroke({ erase: false, size: 2, points });
    expect(kept?.points).toHaveLength(40_000);
  });

  it('keeps every stroke of a painted area (was 300)', () => {
    const strokes = Array.from({ length: 2_000 }, (_, i) => stroke(i));
    const shape = normalizeAreaShape({ kind: 'paint', strokes });
    expect(shape?.kind === 'paint' && shape.strokes).toHaveLength(2_000);
  });

  it('lays every copy and tile of a path brush along a long path (was 1000)', () => {
    const long = [
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 50_000, y: 0 },
        ],
      },
    ];
    const copies = scatterCopies(long, {
      size: 10,
      sizeVary: 0,
      spacing: 1,
      spacingVary: 0,
      scatter: 0,
      scatterVary: 0,
      rotation: 0,
      rotationVary: 0,
      toPath: false,
      seed: 1,
    });
    // One every 10 px, to the end.
    expect(copies).toHaveLength(5_001);
    expect(copies.at(-1)?.x).toBeCloseTo(50_000);
    const tiles = patternTiles(long, {
      width: 10,
      aspects: { side: 1 },
      spacing: 0,
      fit: 'stretch',
    });
    expect(tiles).toHaveLength(5_000);
    expect(tiles.at(-1)?.map(1, 0).x).toBeCloseTo(50_000);
  });
});

describe('what is pasted as text', () => {
  const kept = (kind: string, prop: string, value: string) => {
    const spec = getLayerSpec(kind)?.props[prop];
    if (!spec) throw new Error(`no ${kind}.${prop}`);
    return normalizeValue(spec, value);
  };

  it('keeps every row of a graph’s data and every series color (RT-150)', () => {
    const rows = Array.from(
      { length: 5_000 },
      (_, r) => `row ${r},${r},${r * 2}`,
    );
    const data = [',a,b', ...rows].join('\n');
    expect(data.length).toBeGreaterThan(8_000);
    expect(kept('graph', 'data', data)).toBe(data);
    expect(parseGraphData(data).labels).toHaveLength(5_000);
    const colors = Array.from({ length: 200 }, () => '#3b6fd4').join(' ');
    expect(kept('graph', 'colors', colors)).toBe(colors);
  });

  it('keeps an SVG filter, tab stops and a font’s axes whole', () => {
    const filter = `<filter>${'<feOffset dx="1" dy="1"/>'.repeat(2_000)}</filter>`;
    expect(filter.length).toBeGreaterThan(20_000);
    expect(kept('svg-filter', 'filter', filter)).toBe(filter);
    const stops = Array.from({ length: 200 }, (_, i) => `${i * 10} left`).join(
      '; ',
    );
    expect(kept('text', 'tabStops', stops)).toBe(stops);
    const axes = Array.from(
      { length: 64 },
      (_, i) => `"ax${i % 10}${i}" 100`,
    ).join(', ');
    expect(kept('text', 'variations', axes)).toBe(axes);
  });

  it('keeps a graph’s prefix and suffix whole, and every color Color Range samples (RT-152)', () => {
    const prefix = 'USD per unit, ';
    expect(prefix.length).toBeGreaterThan(12);
    expect(kept('graph', 'prefix', prefix)).toBe(prefix);
    const colors = Array.from(
      { length: 40 },
      (_, i) => `#${(i * 4).toString(16).padStart(2, '0')}8040`,
    );
    const area = normalizeArea({
      parts: [
        { op: 'add', shape: { kind: 'range', select: 'sampled', colors } },
      ],
    });
    const shape = area?.parts[0].shape as { colors?: string[] };
    expect(shape.colors).toEqual(colors);
  });
});

describe('names as long as given (no limit; were cut at 60 and 120, RT-139)', () => {
  const name = `A ${'very '.repeat(100)}long name`;

  it('an artboard and a LUT keep theirs', () => {
    const boards = getLayerSpec('artboards')?.props.boards;
    const lut = getLayerSpec('lut')?.props.lut;
    if (!boards || !lut) throw new Error('no artboards or LUT');
    const [board] = normalizeValue(boards, [
      { name, x: 0, y: 0, width: 100, height: 100 },
    ]) as { name: string }[];
    expect(board.name).toBe(name);
    expect(normalizeValue(lut, { name, asset: 'a1' })).toEqual({
      name,
      asset: 'a1',
    });
  });
});

describe('value ranges at least Photoshop’s and Illustrator’s (RT-139)', () => {
  const spec = (kind: string, prop: string) => {
    const found = getLayerSpec(kind)?.props[prop];
    if (!found) throw new Error(`no ${kind}.${prop}`);
    return found;
  };

  it('sets a text’s size from 0.001% of the shorter side with no most (was 1–40%)', () => {
    // Photoshop 0.01–1296 pt, Illustrator 0.1–1296 pt: at any resolution,
    // so against the picture neither has an end.
    const size = spec('text', 'size');
    expect(normalizeValue(size, 0.001)).toBe(0.001);
    expect(normalizeValue(size, 2_000)).toBe(2_000);
    // The slider still runs where it did; a typed value goes past it.
    expect(size.type === 'number' && [size.sliderMin, size.sliderMax]).toEqual([
      1, 40,
    ]);
    const tracking = spec('text', 'letterSpacing');
    expect(
      tracking.type === 'number' && [tracking.sliderMin, tracking.sliderMax],
    ).toEqual([-10, 60]);
  });

  it('sets a graph’s, a dimension’s and a run’s type at any size, tracking −100–1000% (were 1–15%, 0.5–20%, 10–1000%, −10–60%)', () => {
    // Photoshop's and Illustrator's tracking is −1000–10,000 thousandths
    // of an em.
    expect(normalizeValue(spec('graph', 'fontSize'), 0.001)).toBe(0.001);
    expect(normalizeValue(spec('graph', 'fontSize'), 500)).toBe(500);
    expect(normalizeValue(spec('dimension', 'fontSize'), 500)).toBe(500);
    const tracking = spec('text', 'letterSpacing');
    expect(normalizeValue(tracking, -100)).toBe(-100);
    expect(normalizeValue(tracking, 1_000)).toBe(1_000);
    expect(normalizeValue(tracking, 2_000)).toBe(1_000);
    const [run] = normalizeRuns([
      { start: 0, end: 1, scale: 0.01, letterSpacing: 1_000 },
    ]);
    expect([run.scale, run.letterSpacing]).toEqual([0.01, 1_000]);
    const [large] = normalizeRuns([{ start: 0, end: 1, scale: 50_000 }]);
    expect(large.scale).toBe(50_000);
  });

  it('repeats in a grid of any rows and columns (was 50 × 50)', () => {
    expect(normalizeValue(spec('repeat', 'rows'), 200)).toBe(200);
    expect(normalizeValue(spec('repeat', 'columns'), 120)).toBe(120);
    expect(
      repeatMaps(
        {
          mode: 'grid',
          count: 8,
          x: 50,
          y: 50,
          turn: true,
          columns: 120,
          rows: 200,
          gapX: 0,
          gapY: 0,
          stagger: 'none',
          axis: 90,
        },
        { width: 1000, height: 1000 },
        { x: 0, y: 0, width: 10, height: 10 },
      ),
    ).toHaveLength(24_000);
  });

  it('makes any number of Transform effect copies (was 50)', () => {
    const [effect] = normalizeEffects([{ type: 'transform', copies: 500 }]);
    expect((effect as { copies: number }).copies).toBe(500);
  });

  it('scales and moves with the Transform effect any amount (were 0–1000% and ±100%)', () => {
    const [effect] = normalizeEffects([
      { type: 'transform', scaleX: 5_000, scaleY: 0, moveX: -500, moveY: 800 },
    ]);
    expect(effect).toMatchObject({
      scaleX: 5_000,
      scaleY: 0,
      moveX: -500,
      moveY: 800,
    });
    // A canvas made smaller keeps a move's pixels, past the old ±100%.
    const [scaled] = scaleEffects([{ type: 'transform', moveX: 90 }], 4);
    expect((scaled as { moveX: number }).moveX).toBe(360);
  });

  it('keeps a layer’s box any size, anywhere, turned to a millionth of a degree (were 4× the image, 1% on it, 0.1°)', () => {
    const box = { x: 0, y: 0, width: 0.5, height: 0.5, rotation: 0 };
    const placement = prop.transform({ label: 'Placement', default: box });
    // Photoshop keeps a layer far past the canvas, and wholly off it.
    const far = { x: -50, y: 30, width: 100, height: 0.5, rotation: 12.3456 };
    expect(normalizeValue(placement, far)).toEqual(far);
    const off = { x: 1.5, y: -2, width: 0.25, height: 0.25, rotation: 0 };
    expect(normalizeValue(placement, off)).toEqual(off);
    // Turned as finely as given, its float noise left out.
    expect(normalizeValue(placement, { ...box, rotation: 370.123456 })).toEqual(
      { ...box, rotation: 10.123456 },
    );
  });

  it('resizes by any percentage, its slider where it was (was 1–400%)', () => {
    const scale = spec('resize', 'scale');
    expect(normalizeValue(scale, 0.01)).toBe(0.01);
    expect(normalizeValue(scale, 2_000)).toBe(2_000);
    expect(
      scale.type === 'number' && [scale.sliderMin, scale.sliderMax],
    ).toEqual([1, 400]);
    const props = {
      ...Object.fromEntries(
        Object.entries(getLayerSpec('resize')?.props ?? {}).map(
          ([key, each]) => [key, each.default],
        ),
      ),
      mode: 'scale',
      scale: 2_000,
    } as Parameters<typeof resizeTarget>[1];
    expect(resizeTarget({ width: 300, height: 200 }, props)).toEqual({
      width: 6_000,
      height: 4_000,
    });
  });

  it('stretches letters and shifts them off the baseline any amount (were 10–400% and ±100%)', () => {
    // Photoshop's scales are 0–1000%, Illustrator's more; a baseline shift
    // in points has no end against a size.
    const [run] = normalizeRuns([
      {
        start: 0,
        end: 1,
        horizontalScale: 0.01,
        verticalScale: 5_000,
        baselineShift: -5_000,
      },
    ]);
    expect([run.horizontalScale, run.verticalScale, run.baselineShift]).toEqual(
      [0.01, 5_000, -5_000],
    );
    const shift = spec('text', 'baselineShift');
    expect(normalizeValue(shift, 500)).toBe(500);
    expect(normalizeValue(shift, -500)).toBe(-500);
    expect(
      shift.type === 'number' && [shift.sliderMin, shift.sliderMax],
    ).toEqual([-100, 100]);
  });

  it('slants a box and a selection to 89.99°, never to 90 (were 80 and 85)', () => {
    const box = { x: 0, y: 0, width: 0.5, height: 0.5, rotation: 0 };
    const placement = prop.transform({ label: 'Placement', default: box });
    expect(normalizeValue(placement, { ...box, skewX: 89.99 })).toEqual({
      ...box,
      skewX: 89.99,
    });
    expect(normalizeValue(placement, { ...box, skewY: -120 })).toEqual({
      ...box,
      skewY: -89.99,
    });
    const area = normalizeArea({
      parts: [
        {
          op: 'add',
          shape: {
            kind: 'rect',
            rect: { x: 0, y: 0, width: 0.5, height: 0.5 },
          },
        },
      ],
    });
    if (!area) throw new Error('no area');
    const frame = { width: 100, height: 100 };
    expect(transformArea(area, { skewX: 89.9 }, frame)).not.toBeNull();
    expect(transformArea(area, { skewX: 90 }, frame)).toBeNull();
  });

  it('keeps a selection softened inside another at any depth (was 8)', () => {
    let area = normalizeArea({
      parts: [
        {
          op: 'add',
          shape: { kind: 'rect', rect: { x: 0, y: 0, width: 1, height: 1 } },
        },
      ],
      feather: 1,
    });
    for (let i = 0; i < 40; i++) {
      area = normalizeArea({
        parts: [
          { op: 'add', shape: { kind: 'area', area } },
          {
            op: 'add',
            shape: {
              kind: 'rect',
              rect: { x: i / 100, y: 0, width: 0.01, height: 0.01 },
            },
          },
        ],
        feather: 1,
      });
    }
    let depth = 0;
    let at = area;
    while (at?.parts[0].shape.kind === 'area') {
      at = at.parts[0].shape.area;
      depth++;
    }
    expect(depth).toBe(40);
  });

  it('keeps a moved selection’s map whole, past 10^4 (a steep slant, scaled)', () => {
    const inner = normalizeArea({
      parts: [
        {
          op: 'add',
          shape: { kind: 'rect', rect: { x: 0, y: 0, width: 1, height: 1 } },
        },
      ],
    });
    const matrix = [10, 0, 57_290, 10, 0, 0];
    const area = normalizeArea({
      parts: [{ op: 'add', shape: { kind: 'moved', area: inner, matrix } }],
    });
    expect(area?.parts[0].shape).toMatchObject({ kind: 'moved', matrix });
  });
});
