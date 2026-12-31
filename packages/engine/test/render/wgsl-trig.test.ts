import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WGSL_TRIG } from '../../src/render/gpu/math/trig';
import { SRC, shaders, sources } from './wgsl-sources';

/*
 * WGSL lets sin and cos be 2^-11 off and atan2 4096 ulps, and leaves
 * atan2(0, 0) undefined; SwiftShader, the WebGPU a device without a
 * usable GPU runs, is 1.9e-4 off in sin and cos, past what the exact
 * checks allow (255/4096 of a level). So shaders use `WGSL_TRIG`, whose
 * arithmetic WGSL holds every device to: here its own text runs as
 * JavaScript against Math (`gpu-trig.test.ts` works it out in floats),
 * and no shader calls the built-ins.
 */

type Vec2 = { x: number; y: number };

/** `WGSL_TRIG`'s functions, the same text run as JavaScript (in doubles). */
function trigAsJavaScript(): {
  sin_cos_turns: (t: number) => Vec2;
  precise_atan2: (y: number, x: number) => number;
} {
  const code = WGSL_TRIG.replace(/\/\/.*$/gm, '')
    .replace(/const (\w+): \w+ =/g, 'const $1 =')
    .replace(
      /fn (\w+)\(([^)]*)\) -> \w+ \{/g,
      (_, name: string, params: string) =>
        `function ${name}(${params.replace(/:\s*\w+/g, '')}) {`,
    )
    .trim();
  // WGSL's round is to the nearest even on a half.
  const round = (v: number) => {
    const r = Math.round(v);
    return Math.abs(v % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
  };
  return new Function(
    'round',
    'select',
    'vec2f',
    'i32',
    'abs',
    `${code}\nreturn { sin_cos_turns, precise_atan2 };`,
  )(
    round,
    (no: unknown, yes: unknown, choose: boolean) => (choose ? yes : no),
    (x: number, y: number) => ({ x, y }),
    Math.trunc,
    Math.abs,
  );
}

describe('WGSL_TRIG', () => {
  const { sin_cos_turns, precise_atan2 } = trigAsJavaScript();

  it('gives sine and cosine within 2e-7, each quarter turn and many turns out', () => {
    let worst = 0;
    for (let i = 0; i <= 20_000; i++) {
      const t = -16 + i * 0.0016 + 1e-5;
      const { x: s, y: c } = sin_cos_turns(t);
      const x = 2 * Math.PI * t;
      worst = Math.max(
        worst,
        Math.abs(s - Math.sin(x)),
        Math.abs(c - Math.cos(x)),
      );
    }
    expect(worst).toBeLessThan(2e-7);
    for (const t of [0, 0.25, 0.5, -0.25, 1e-7, -1e-7]) {
      expect(sin_cos_turns(t).x).toBeCloseTo(Math.sin(2 * Math.PI * t), 7);
      expect(sin_cos_turns(t).y).toBeCloseTo(Math.cos(2 * Math.PI * t), 7);
    }
  });

  it('gives atan2 within 3e-7 all round, and 0 for (0, 0) as Math.atan2', () => {
    let worst = 0;
    for (let i = 0; i < 360 * 8; i++) {
      const turn = (i / 8) * (Math.PI / 180);
      for (const radius of [1e-6, 0.37, 1, 250]) {
        const y = radius * Math.sin(turn);
        const x = radius * Math.cos(turn);
        worst = Math.max(
          worst,
          Math.abs(precise_atan2(y, x) - Math.atan2(y, x)),
        );
      }
    }
    expect(worst).toBeLessThan(3e-7);
    expect(precise_atan2(0, 0)).toBe(0);
    expect(precise_atan2(0, -2)).toBeCloseTo(Math.PI, 7);
    expect(precise_atan2(3, 0)).toBeCloseTo(Math.PI / 2, 7);
    expect(precise_atan2(-3, 0)).toBeCloseTo(-Math.PI / 2, 7);
  });
});

/** The lines of `shader` that call one of WGSL's built-in trigonometric functions. */
const builtInTrig = (shader: string) =>
  shader
    .split('\n')
    .map((line) => line.replace(/\/\/.*/, ''))
    .filter((line) =>
      /(?<![\w.])(sin|cos|tan|asin|acos|atan|atan2)\s*\(/.test(line),
    );

describe('WGSL trigonometry', () => {
  it('is never the built-ins, whose precision WGSL leaves loose', () => {
    const wrong: string[] = [];
    for (const path of sources(SRC)) {
      for (const shader of shaders(readFileSync(path, 'utf8'))) {
        for (const line of builtInTrig(shader)) {
          wrong.push(`${relative(SRC, path)}: ${line.trim()}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('catches a built-in call', () => {
    expect(builtInTrig('let h = atan2(lab.z, lab.y);')).toHaveLength(1);
    expect(builtInTrig('let s = sin(PI * t);')).toHaveLength(1);
    expect(
      builtInTrig(
        'let s = sin_cos_turns(0.5 * t).x; let a = precise_atan2(y, x); let b = precise_atan(v);',
      ),
    ).toEqual([]);
  });
});
