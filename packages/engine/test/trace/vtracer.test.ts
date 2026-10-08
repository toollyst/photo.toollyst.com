import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import { sha256 } from '../../src/models/fetch';
import {
  MAX_TRACE_COLORS,
  TRACE_PRESETS,
  traceOptions,
} from '../../src/trace/settings';
import {
  createVtracer,
  VTRACER_WASM_SHA256,
  VTRACER_WASM_URL,
  type Vtracer,
} from '../../src/trace/vtracer';

// The same file the worker downloads, from node_modules at the pinned version.
const require = createRequire(import.meta.url);
const wasmFile = join(
  dirname(require.resolve('@visioncortex/vtracer/package.json')),
  'pkg/vtracer_wasm_bg.wasm',
);
const bytes = new Uint8Array(readFileSync(wasmFile));

/** A white picture with a red disc and a blue square holding a white square. */
function picture(width: number, height: number, clearLeft = 0) {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let color = [255, 255, 255, 255];
      if ((x - 40) ** 2 + (y - 40) ** 2 < 400) color = [220, 20, 20, 255];
      if (x > 70 && x < 110 && y > 20 && y < 60) color = [20, 40, 220, 255];
      if (x > 85 && x < 95 && y > 35 && y < 45) color = [255, 255, 255, 255];
      if (x < clearLeft) color = [0, 0, 0, 0];
      rgba.set(color, (y * width + x) * 4);
    }
  }
  return rgba;
}

const fills = (svg: string) =>
  [...svg.matchAll(/fill="(#[0-9A-F]{6})"/g)].map((match) => match[1]);

describe('VTracer', () => {
  let vtracer: Vtracer;
  beforeAll(async () => {
    vtracer = await createVtracer(bytes);
  });

  it('is the pinned version, checked by its hash', async () => {
    expect(VTRACER_WASM_URL).toContain('@visioncortex/vtracer@1.0.0-alpha.4/');
    expect(await sha256(bytes)).toBe(VTRACER_WASM_SHA256);
  });

  it('traces colored shapes into one filled path each, not overlapping', () => {
    const svg = vtracer.vectorize(
      picture(120, 80),
      120,
      80,
      traceOptions({ preset: 'logo' }),
    );
    expect(svg).toContain('width="120" height="80"');
    expect(new Set(fills(svg))).toEqual(
      new Set(['#FFFFFF', '#DC1414', '#1428DC']),
    );
  });

  it('leaves clear pixels out', () => {
    const svg = vtracer.vectorize(
      picture(120, 80, 10),
      120,
      80,
      traceOptions({ preset: 'logo' }),
    );
    // The white starts past the clear strip.
    expect(svg).toMatch(/d="M10,/);
  });

  it('traces a sketch in black alone', () => {
    const svg = vtracer.vectorize(
      picture(120, 80),
      120,
      80,
      traceOptions({ preset: 'sketch' }),
    );
    expect(new Set(fills(svg))).toEqual(new Set(['#000000']));
  });

  it('traces with every preset, and many times over', () => {
    for (const preset of TRACE_PRESETS) {
      for (let i = 0; i < 3; i++) {
        const svg = vtracer.vectorize(
          picture(120, 80),
          120,
          80,
          traceOptions({ preset, colors: 4 }),
        );
        expect(fills(svg).length).toBeGreaterThan(0);
      }
    }
  });

  it('says what is wrong with its options', () => {
    expect(() =>
      vtracer.vectorize(picture(120, 80), 120, 80, {
        ...traceOptions({ preset: 'logo' }),
        clustering: 'nope' as 'bw',
      }),
    ).toThrow(/clustering/);
  });
});

describe('trace options', () => {
  it('cut every preset into shapes that do not overlap', () => {
    for (const preset of TRACE_PRESETS) {
      expect(traceOptions({ preset }).hierarchical).toBe('cutout');
    }
  });

  it('keep the colors asked for within 2–32', () => {
    expect(traceOptions({ preset: 'logo', colors: 3 }).maxColors).toBe(3);
    expect(traceOptions({ preset: 'photo', colors: 99 }).maxColors).toBe(
      MAX_TRACE_COLORS,
    );
    expect(traceOptions({ preset: 'logo', colors: 0 }).maxColors).toBe(2);
    expect(traceOptions({ preset: 'sketch', colors: 5 }).maxColors).toBe(
      undefined,
    );
  });
});
