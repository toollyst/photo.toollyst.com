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
  warpCells,
} from '../../src';
import { meshTriangles } from '../../src/core/gradient-mesh';
import { parseGraphData } from '../../src/core/graph-data';
import { MAX_DURATION, normalizeTracks } from '../../src/core/timeline';
import { normalizeWidthPoints } from '../../src/core/variable-stroke';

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
