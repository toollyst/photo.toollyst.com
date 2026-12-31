import { describe, expect, it } from 'vitest';

import {
  type RulerSide,
  rulerStep,
  rulerTicks,
} from '../../../src/core/graph/ruler';
import { toPixels, UNITS } from '../../../src/core/graph/units';

const side = (extra: Partial<RulerSide>): RulerSide => ({
  unit: 'px',
  ppi: 300,
  length: 6000,
  scale: 1,
  offset: 40,
  from: 20,
  to: 1300,
  ...extra,
});

describe('a ruler', () => {
  it('has each mark on the pixel it says, at every zoom, in every unit', () => {
    for (const unit of UNITS) {
      for (const ppi of [72, 96, 300, 299.5]) {
        for (const scale of [0.05, 0.13, 0.333, 0.5, 1, 1.7, 4, 16, 32]) {
          for (const zero of [0, 123.4]) {
            const offset = -7331.25 * scale;
            const at = side({ unit, ppi, scale, zero, offset });
            const ticks = rulerTicks(at);
            const said = `${unit} at ${scale}`;
            expect(ticks.length, said).toBeGreaterThan(5);
            for (const tick of ticks) {
              const px = toPixels(tick.value, unit, ppi, at.length) ?? 0;
              const on = offset + (zero + px) * scale;
              expect(Math.abs(on - tick.at), said).toBeLessThan(0.01);
              expect(tick.at).toBeGreaterThanOrEqual(at.from - 0.01);
              expect(tick.at).toBeLessThanOrEqual(at.to + 0.01);
            }
          }
        }
      }
    }
  });

  it('leaves room for its numbers and has neither too few nor too many', () => {
    for (const unit of UNITS) {
      for (let scale = 0.05; scale <= 32; scale *= 1.21) {
        const ticks = rulerTicks(side({ unit, scale }));
        const numbered = ticks.filter(({ size }) => size === 'numbered');
        const said = `${unit} at ${scale.toFixed(2)}`;
        expect(numbered.length, said).toBeGreaterThan(0);
        for (const [i, tick] of ticks.entries()) {
          if (i) expect(tick.at - ticks[i - 1].at).toBeGreaterThanOrEqual(5);
        }
        for (const [i, tick] of numbered.entries()) {
          if (!i) continue;
          const gap = tick.at - numbered[i - 1].at;
          expect(gap, said).toBeGreaterThanOrEqual(55.9);
          if (unit !== 'px' || scale < 20) expect(gap, said).toBeLessThan(290);
        }
      }
    }
  });

  it('says round numbers: tens, and halves of an inch', () => {
    expect(rulerStep(side({ scale: 1 }))).toEqual({ value: 100, cuts: 10 });
    expect(rulerStep(side({ scale: 32 }))?.value).toBe(2);
    expect(rulerStep(side({ unit: 'in', ppi: 96 }))?.value).toBe(1);
    expect(rulerStep(side({ unit: 'in', ppi: 96, scale: 4 }))?.value).toBe(
      0.25,
    );
    expect(rulerStep(side({ unit: 'mm', scale: 1 }))?.value).toBe(5);
    const values = rulerTicks(side({ unit: 'cm', scale: 4 })).map(
      ({ value }) => value,
    );
    for (const value of values) {
      expect(String(value).length, String(value)).toBeLessThan(7);
    }
  });

  it('never cuts a pixel', () => {
    for (let scale = 0.05; scale <= 64; scale *= 1.3) {
      for (const { value } of rulerTicks(side({ scale }))) {
        expect(Number.isInteger(value)).toBe(true);
      }
    }
  });

  it('counts from where 0 is', () => {
    const [zero] = rulerTicks(side({ zero: 200, scale: 2 })).filter(
      ({ value }) => value === 0,
    );
    expect(zero).toMatchObject({ at: 440, size: 'numbered' });
  });
});
