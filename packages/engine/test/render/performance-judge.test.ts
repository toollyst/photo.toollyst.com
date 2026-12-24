import { describe, expect, it } from 'vitest';
import {
  type BenchMeta,
  type BenchResults,
  type BenchRow,
  compared,
  isOpen,
  judge,
  noisyRows,
  type QUIET,
  report,
} from '../../testing/performance-judge';

/*
 * The G5 bench's verdicts (`testing/performance-judge.ts`): the user's
 * numbers, the two exceptions, what errs and what did nothing never within,
 * and a busy machine's rows not judged, by each machine's own rule.
 */

const calm = { load: 2, freeGB: 20, swapMB: 100 };
const meta: BenchMeta = {
  commit: 'abc1234',
  date: '2026-12-24',
  where: 'mac',
  machine: {},
  browser: 'chromium',
  software: false,
};

/** Three passes of one row, `medians` theirs. */
function results(
  row: Partial<BenchRow>,
  medians: number[] = [500, 500, 500],
  more: Partial<BenchMeta> = {},
): BenchResults {
  return {
    meta: { ...meta, ...more },
    passes: 3,
    rows: medians.map((median, pass) => ({
      pass,
      section: 'layers',
      name: 'blur',
      at: '24mp',
      ms: [median],
      median,
      before: calm,
      after: calm,
      ...row,
    })),
  };
}
const verdictOf = (given: BenchResults, quiet?: typeof QUIET) => {
  const [row] = judge(given, quiet);
  return [row.verdict, row.why];
};
const three = (ms: number) => [ms, ms, ms];

describe('a row’s verdict', () => {
  it('is by G5’s numbers: just under, the same, over', () => {
    const stack = (given: number) => ({
      section: 'heavy' as const,
      name: `stack × ${given} median`,
      shots: { given, own: given },
    });
    for (const [row, budget] of [
      [{}, 1000],
      [{ section: 'heavy', name: 'transform 45° + fill' }, 1000],
      [{ section: 'gallery', name: 'gallery cutout' }, 1000],
      [{ section: 'live', name: 'exposure', at: 'preview' }, 16],
      [{ section: 'settle', name: 'exposure' }, 250],
      [{ section: 'denoise', name: 'denoise', at: 'preview' }, 1000],
      [stack(16), 1000],
      [stack(80), 5000],
      [{ ...stack(300), at: 'preview' }, 1000],
    ] as [Partial<BenchRow>, number][]) {
      const at = (ms: number) => verdictOf(results(row, three(ms)))[0];
      expect(at(budget - 0.1), `${row.name}`).toBe('기준 안');
      expect(at(budget), `${row.name}`).toBe('기준 안');
      expect(at(budget + 0.1), `${row.name}`).toBe('넘음');
    }
  });

  it('is by the passes’ median, their least and most told', () => {
    expect(judge(results({}, [1200, 900, 950]))[0]).toMatchObject({
      median: 950,
      min: 900,
      max: 1200,
      verdict: '기준 안',
    });
    expect(verdictOf(results({}, [1200, 900, 1100]))[0]).toBe('넘음');
    expect(verdictOf(results({}, [500, 500]))[1]).toMatch(/세 번 재지 않음/);
  });

  it('excepts denoise and the AI upscale at 24 MP alone: their previews are held to a second', () => {
    for (const [name, decided] of [
      ['denoise', '2026-10-26'],
      ['upscale', '2026-12-24'],
    ]) {
      const [row] = judge(results({ name, models: [1, 1] }, three(60000)));
      expect([row.verdict, row.why]).toEqual([
        '판정하지 않음',
        `1초의 예외(사용자, ${decided})`,
      ]);
      // Our part of it is still told, and nothing is left to do.
      expect(row.median).toBe(60000);
      expect(isOpen(row)).toBe(false);
    }
    const preview = (ms: number) =>
      verdictOf(results({ name: 'upscale', at: 'preview' }, three(ms)))[0];
    expect(preview(1000)).toBe('기준 안');
    expect(preview(1000.1)).toBe('넘음');
    // Another model's layer is held at 24 MP as any.
    expect(
      verdictOf(results({ name: 'cutout', models: [1, 1] }, three(60000)))[0],
    ).toBe('넘음');
  });

  it('of one that failed is an error, over or not, never over', () => {
    const lost = results({}, three(2000));
    lost.rows[1] = { ...lost.rows[1], error: 'The GPU was lost meanwhile.' };
    expect(verdictOf(lost)).toEqual(['오류', 'The GPU was lost meanwhile.']);
    expect(isOpen(judge(lost)[0])).toBe(true);
  });

  it('of one with nothing to do is none, told apart from those that never have', () => {
    const idle = results({ passthrough: true }, three(0));
    expect(verdictOf(idle)).toEqual(['판정하지 않음', '할 일이 없었음']);
    expect(isOpen(judge(idle)[0])).toBe(true);
    const output = results({ name: 'encode', passthrough: true }, three(0));
    expect(verdictOf(output)[0]).toBe('판정하지 않음');
    expect(isOpen(judge(output)[0])).toBe(false);
  });

  it('of a model’s layer is of our part, and only when the model ran each time', () => {
    const [ran] = judge(results({ name: 'cutout', models: [1, 1, 1, 1] }));
    expect(ran.verdict).toBe('기준 안');
    expect(ran.notes).toContain('대역 모델, 우리 몫');
    expect(
      verdictOf(results({ name: 'cutout', models: [1, 0, 0, 0] })),
    ).toEqual(['판정하지 않음', '모델이 다시 돌지 않은 실행이 있음']);
  });

  it('is not given for sizes and sections G5 says nothing of, nor the CPU’s WebGPU', () => {
    for (const given of [
      results({ at: '12mp' }),
      results({ section: 'chain', name: 'chain' }),
      results({ section: 'export', name: 'jpeg' }),
      results({ section: 'screen', name: 'drag' }),
    ]) {
      expect(verdictOf(given)[0]).toBe('판정하지 않음');
      expect(isOpen(judge(given)[0])).toBe(false);
    }
    // One G5 has a number for, taken where it can't be judged, is left to do.
    for (const more of [{ software: true }, { where: 'other' as const }]) {
      const given = results({}, three(1), more);
      expect(verdictOf(given)[0]).toBe('판정하지 않음');
      expect(isOpen(judge(given)[0])).toBe(true);
    }
  });

  it('tells a cut-out’s settings, which its name does not', () => {
    expect(judge(results({ name: 'cutout' }))[0].notes[0]).toMatch(/Defringe/);
  });

  it('tells how far the panorama’s row warps, and how much a filling row had clear', () => {
    expect(judge(results({ name: 'panorama' }))[0].notes).toEqual(['펴기 25%']);
    const filled = results({ name: 'panorama fill edges', empty: 0.07961 });
    expect(judge(filled)[0].notes).toEqual(['빈 곳 7.96%']);
  });

  it('of a merge made a band at a time is none on the runner, whose budget is small', () => {
    const banded = { name: 'stack', banded: true };
    expect(verdictOf(results(banded))[0]).toBe('기준 안');
    expect(
      verdictOf(results(banded, three(18000), { where: 'runner' })),
    ).toEqual(['판정하지 않음', '띠로 나눔: 러너의 작은 예산']);
  });
});

describe('a busy machine’s row is never within', () => {
  const busy = (after: Partial<typeof calm>, where: 'mac' | 'runner') =>
    results({ after: { ...calm, ...after } }, three(500), { where });

  it('on the user’s Mac: load, any swap more, never the memory free', () => {
    expect(verdictOf(busy({}, 'mac'))[0]).toBe('기준 안');
    // The bench itself puts 8 GiB of shots on the GPU.
    expect(verdictOf(busy({ freeGB: 0.5 }, 'mac'))[0]).toBe('기준 안');
    for (const after of [{ load: 20 }, { swapMB: 101 }]) {
      expect(verdictOf(busy(after, 'mac'))[0]).toBe('판정하지 않음');
      expect(isOpen(judge(busy(after, 'mac'))[0])).toBe(true);
    }
    // Nor over.
    const slow = results({ after: { ...calm, load: 30 } }, three(5000));
    expect(verdictOf(slow)[0]).toBe('판정하지 않음');
  });

  it('on a runner: none until its limits are set, then swap more and the passes’ spread', () => {
    const quiet = { mac: { load: 20 }, runner: null };
    expect(verdictOf(busy({}, 'runner'), quiet)).toEqual([
      '판정하지 않음',
      '러너의 문턱을 아직 정하지 않음',
    ]);
    const set = { ...quiet, runner: { swapMB: 50, spread: 1.3 } };
    // Its memory is never 8 GB free.
    expect(verdictOf(busy({ freeGB: 1 }, 'runner'), set)[0]).toBe('기준 안');
    expect(verdictOf(busy({ swapMB: 150 }, 'runner'), set)[0]).toBe('기준 안');
    expect(verdictOf(busy({ swapMB: 151 }, 'runner'), set)[0]).toBe(
      '판정하지 않음',
    );
    const spread = (medians: number[]) =>
      verdictOf(results({}, medians, { where: 'runner' }), set)[0];
    expect(spread([500, 600, 650])).toBe('기준 안');
    expect(spread([500, 600, 651])).toBe('판정하지 않음');
    expect(spread([0.2, 0.4, 0.4])).toBe('기준 안');
  });
});

describe('a noisy row taken again', () => {
  const swapped = { after: { ...calm, swapMB: 300 } };
  const taken = (...rounds: BenchResults[]): BenchResults => ({
    ...rounds[0],
    rows: rounds.flatMap(({ rows }, round) =>
      rows.map((row) => ({ ...row, round })),
    ),
  });

  it('is asked for by its row’s name, once, and only where G5 has a number', () => {
    const all = taken(results(swapped));
    for (const row of [
      { ...swapped, at: 'preview' },
      { ...swapped, section: 'live', name: 'adjust (bottom)', at: 'preview' },
      { ...swapped, section: 'settle', name: 'adjust (top)' },
      { ...swapped, section: 'export', name: 'jpeg' },
      { ...swapped, name: 'trim', passthrough: true },
      { name: 'grain' },
    ] as Partial<BenchRow>[]) {
      all.rows.push(...results(row).rows);
    }
    expect(noisyRows(all)).toEqual(['blur', 'slider']);
  });

  it('is judged by its new numbers; one judged before keeps its own', () => {
    const again = taken(results(swapped, three(3000)), results({}, three(800)));
    expect(judge(again)[0]).toMatchObject({ verdict: '기준 안', median: 800 });
    expect(noisyRows(again)).toEqual([]);
    // Over when quiet: another round does not mend it.
    const over = taken(results({}, three(3000)), results({}, three(800)));
    expect(verdictOf(over)[0]).toBe('넘음');
    // Noisy each time: left to do, told by name.
    const never = taken(results(swapped), results(swapped));
    expect(noisyRows(never)).toEqual(['blur']);
    expect(report(never)).toMatch(
      /남은 것.*: 1\n\n- blur \(24mp\): 판정하지 않음, 스왑/,
    );
  });
});

describe('the report', () => {
  it('gathers what is over, what failed and why the rest is not judged', () => {
    const all = results({}, three(500));
    for (const row of [
      { name: 'transform', median: 4000 },
      { name: 'grain', error: 'Out of memory.' },
      { name: 'trim', passthrough: true },
    ]) {
      all.rows.push(...results(row).rows.map((each) => ({ ...each, ...row })));
    }
    const words = report(all);
    expect(words).toMatch(/넘은 줄: 1[\s\S]*transform/);
    expect(words).toMatch(
      /오류\(있으면 끝나지 않은 것\): 1[\s\S]*Out of memory/,
    );
    expect(words).toContain('- 할 일이 없었음: trim (24mp)');
  });

  it('compares two builds by turns: quicker only past their spread', () => {
    const file = (...medians: number[]) => results({}, medians);
    const [sure] = compared([file(100), file(110)], [file(50), file(60)]);
    expect(sure).toMatchObject({ before: [100, 110], quicker: true });
    expect(sure.ratio).toBeCloseTo(105 / 55);
    const [unsure] = compared([file(100), file(110)], [file(50), file(101)]);
    expect(unsure.quicker).toBe(false);
  });
});
