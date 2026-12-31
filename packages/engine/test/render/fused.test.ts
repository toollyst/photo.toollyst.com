import { describe, expect, it } from 'vitest';

import { fusedLayerOf } from '../../src/layers/gpu-points';
import {
  type FusedLayer,
  fusedLayout,
  fusedPassCode,
  rebasedTable,
} from '../../src/render/gpu/math/fused';
import type { PointOp } from '../../src/render/gpu/pass';

/*
 * Adjustments in a row run as one pass (`render/gpu/math/fused.ts`): each
 * layer's WGSL kept apart in one shader. That they draw the same floats as
 * one by one is a GPU's to show (the engine E2E); here, that the shader is
 * put together right and which layers go in it.
 */

const SIZE = { width: 300, height: 200 };

/** Each point layer moved off its default, as a slider would. */
const MOVED: Record<string, Record<string, unknown>> = {
  adjust: { profile: 'vivid', profileAmount: 80, exposure: 0.4 },
  exposure: { exposure: 0.6 },
  curve: { shadows: 20 },
  levels: { auto: false, black: 12, white: 236, gamma: 1.2 },
  hue: { shift: 30, saturation: 10 },
  'color-balance': { midtonesRed: 30 },
  'selective-color': { redsCyan: -20 },
  'channel-mixer': { redGreen: 20 },
  'color-grading': { shadowsSaturation: 40, shadowsHue: 200 },
  vignette: { amount: -40 },
};

const fused = (kind: string, props: Record<string, unknown> = {}) =>
  fusedLayerOf(kind, { ...MOVED[kind], ...props }, SIZE);

const declaredFns = (code: string) =>
  [...code.matchAll(/^fn\s+(\w+)/gm)].map((match) => match[1]);

describe('fused point passes', () => {
  it('reads a table from its own base, reads within reads too', () => {
    expect(rebasedTable('let a = table[k * 4u + table[i]];', 'B')).toBe(
      'let a = table[B + (k * 4u + table[B + (i)])];',
    );
    expect(rebasedTable('my_table[3u] + x.table[1u]', 'B')).toBe(
      'my_table[3u] + x.table[1u]',
    );
  });

  it('keeps a pass’s names apart, its values read from the run’s numbers', () => {
    const op: PointOp = {
      pass: {
        name: 'test',
        values: ['gain', 'light'],
        table: true,
        code: /* wgsl */ `
fn lifted(v: f32) -> f32 { return v * values.gain + table[1u]; }
fn pixel(color: vec4f) -> vec4f {
  let c = vec3f(lifted(color.r), linear_of(color.g), curve_at(color.b, 0u, 4u));
  return vec4f(c * values.light, color.a + f32(textureDimensions(input).x) * 0.0);
}
`,
      },
      values: { gain: 2, light: 1 },
    };
    const code = fusedPassCode(op, 3, 10, 12);
    expect(code).toContain('fn lifted_3(');
    expect(code).toContain('fn pixel_3(');
    expect(code).toContain('lifted_3(color.r)');
    expect(code).toContain('numbers[10u]');
    expect(code).toContain('numbers[11u]');
    expect(code).toContain('table[bitcast<u32>(numbers[12u]) + (1u)]');
    expect(code).toContain('curve_at_3(color.b, 0u, 4u)');
    expect(code).toContain('fn curve_at_3(');
    // Shared helpers and fields stay as they are.
    expect(code).toContain('linear_of(color.g)');
    expect(code).toContain('color.r');
    expect(code).not.toMatch(/values\./);
  });

  it('refuses a pass that reads its input elsewhere, or a value it doesn’t have', () => {
    const pass = (code: string) => ({
      pass: { name: 'test', values: ['a'], code },
      values: { a: 1 },
    });
    expect(() =>
      fusedPassCode(
        pass(
          'fn pixel(c: vec4f) -> vec4f { return textureLoad(input, here, 0); }',
        ),
        0,
        0,
        null,
      ),
    ).toThrow(/reads its input/);
    expect(() =>
      fusedPassCode(
        pass('fn pixel(c: vec4f) -> vec4f { return c * values.b; }'),
        0,
        0,
        null,
      ),
    ).toThrow(/no value "b"/);
  });

  it('puts all ten adjustments in one shader, each function declared once', () => {
    const layers = Object.keys(MOVED).map((kind, i) => {
      const layer = fused(kind, { opacity: i % 3 ? 100 : 60 });
      if (!layer || layer === 'same') throw new Error(`${kind} isn't a point`);
      return layer;
    });
    const { code, places, count } = fusedLayout(layers);
    const fns = declaredFns(code);
    expect(new Set(fns).size).toBe(fns.length);
    for (let k = 0; k < layers.length; k++) {
      expect(fns).toContain(`pixel_${k}`);
    }
    // At full opacity a layer is its own result; below, laid over.
    expect(code).toContain('c = laid(c, pixel_0(c), numbers[');
    expect(code).toContain('  c = pixel_1(c);');
    // The numbers: each layer's values, its table's base and its opacity, in turn.
    expect(places[0].first).toBe(0);
    for (let k = 1; k < places.length; k++) {
      const before = places[k - 1];
      const end = Math.max(
        before.first + layers[k - 1].op.pass.values.length - 1,
        before.base ?? -1,
        before.fade ?? -1,
      );
      expect(places[k].first).toBe(end + 1);
    }
    expect(count).toBeGreaterThan(places.at(-1)?.first ?? 0);
  });

  it('makes the shader once for the same passes and fades', () => {
    const a = fused('exposure') as FusedLayer;
    const b = fused('hue') as FusedLayer;
    const half = { ...b, opacity: 50 };
    expect(fusedLayout([a, b])).toBe(fusedLayout([a, { ...b }]));
    expect(fusedLayout([a, half])).not.toBe(fusedLayout([a, b]));
  });

  it('fuses only a Normal layer with no mask that changes the colors alone', () => {
    expect(fused('exposure', { opacity: 40 })).toMatchObject({ opacity: 40 });
    expect(fused('exposure', { exposure: 0 })).toBe('same');
    expect(fused('exposure', { blend: 'multiply' })).toBeNull();
    expect(fused('exposure', { mask: 'ellipse' })).toBeNull();
    // Automatic levels count the picture first.
    expect(fused('levels', { auto: true })).toBeNull();
    // A blur reads pixels around each one.
    expect(fusedLayerOf('blur', { radius: 4 }, SIZE)).toBeNull();
  });
});
