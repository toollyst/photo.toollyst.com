import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import type { PathData } from '../../src/core/path/vector-path';
import { readSvg } from '../../src/svg/import/read';
import {
  TRACE_ALPHA,
  traceInput,
  tracePalette,
  withoutFill,
} from '../../src/trace/input';
import { TRACE_PRESETS, type TraceSettings } from '../../src/trace/settings';
import { createVtracer, type Vtracer } from '../../src/trace/vtracer';

// The same file the worker downloads, from node_modules at the pinned version.
const require = createRequire(import.meta.url);
const bytes = new Uint8Array(
  readFileSync(
    join(
      dirname(require.resolve('@visioncortex/vtracer/package.json')),
      'pkg/vtracer_wasm_bg.wasm',
    ),
  ),
);

type Rgba = readonly [number, number, number, number];

/** A picture of `width × height`, each pixel the color `at` gives, plus seeded noise of ± `noise`. */
function picture(
  width: number,
  height: number,
  at: (x: number, y: number) => Rgba,
  noise = 0,
) {
  const rgba = new Uint8Array(width * height * 4);
  let seed = 7;
  const jitter = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return Math.round((seed / 0x7fffffff - 0.5) * 2 * noise);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = at(x, y);
      const channels = [r, g, b].map((v) =>
        Math.max(0, Math.min(255, v + jitter())),
      );
      rgba.set([...channels, a], (y * width + x) * 4);
    }
  }
  return rgba;
}

/** A path's subpaths as polygons (curves in ten steps). */
function polygons(path: PathData) {
  return path.map(({ points }) => {
    const out: [number, number][] = [];
    points.forEach((to, i) => {
      const from = points[(i + points.length - 1) % points.length];
      const c1 = from.out ?? from;
      const c2 = to.in ?? to;
      for (let t = 0.1; t < 1.01; t += 0.1) {
        const u = 1 - t;
        out.push([
          u ** 3 * from.x +
            3 * u * u * t * c1.x +
            3 * u * t * t * c2.x +
            t ** 3 * to.x,
          u ** 3 * from.y +
            3 * u * u * t * c1.y +
            3 * u * t * t * c2.y +
            t ** 3 * to.y,
        ]);
      }
    });
    return out;
  });
}

/** Whether `[x, y]` is inside the polygons, even-odd. */
function inside(shapes: [number, number][][], x: number, y: number) {
  let crossings = 0;
  for (const shape of shapes) {
    shape.forEach(([x1, y1], i) => {
      const [x2, y2] = shape[(i + 1) % shape.length];
      if (y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)) {
        crossings++;
      }
    });
  }
  return crossings % 2 === 1;
}

/** The fill of the shape at `[x, y]` of a trace, or null where none is. */
function fillAt(svg: string, x: number, y: number): string | null {
  const items = readSvg(svg).groups.flatMap((group) => group.items);
  for (const item of items) {
    if (item.type !== 'path' || item.fill?.kind !== 'color') continue;
    if (inside(polygons(item.path), x, y)) return item.fill.color;
  }
  return null;
}

const rgbOf = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const distance = (hex: string, rgb: readonly number[]) =>
  Math.hypot(...rgbOf(hex).map((v, i) => v - rgb[i]));

describe('what VTracer is given', () => {
  let vtracer: Vtracer;
  beforeAll(async () => {
    vtracer = await createVtracer(bytes);
  });

  /** A trace as the worker makes one. */
  function trace(
    rgba: Uint8Array,
    width: number,
    height: number,
    settings: TraceSettings,
  ) {
    const input = traceInput(rgba, settings);
    const svg = vtracer.vectorize(input.rgba, width, height, input.options);
    return input.drop ? withoutFill(svg, input.drop) : svg;
  }

  it('keeps a shade its own color, not the dark of a small eye in it', () => {
    // Orange fur, a darker ring of shaded fur, a small dark eye in it, and
    // white: four colors, traced with four. VTracer's own palette made the
    // shade the eye's dark (a dark patch over the eye of a fox).
    const FUR = [205, 115, 45] as const;
    const SHADE = [130, 66, 22] as const;
    const EYE = [32, 22, 16] as const;
    const rgba = picture(
      240,
      160,
      (x, y) => {
        const r = Math.hypot(x - 160, y - 80);
        const [red, green, blue] =
          r < 14 ? EYE : r < 50 ? SHADE : x < 50 ? [235, 230, 220] : FUR;
        return [red, green, blue, 255];
      },
      16,
    );
    const svg = trace(rgba, 240, 160, { preset: 'logo', colors: 4 });
    const shade = fillAt(svg, 160, 115);
    const eye = fillAt(svg, 160, 80);
    expect(shade && eye).toBeTruthy();
    expect(distance(shade ?? '', SHADE)).toBeLessThan(30);
    expect(distance(eye ?? '', EYE)).toBeLessThan(30);
  });

  /** An orange disc and a black bar on clear. */
  const cutOut = (x: number, y: number): Rgba =>
    Math.hypot(x - 40, y - 40) < 25
      ? [230, 120, 40, 255]
      : x > 80 && x < 110 && y > 20 && y < 60
        ? [20, 20, 20, 255]
        : [0, 0, 0, 0];

  it.each(TRACE_PRESETS)('leaves the clear out with %s', (preset) => {
    const svg = trace(picture(120, 80, cutOut), 120, 80, {
      preset,
      colors: 4,
    });
    // No ground under the clear: VTracer's watershed and black and white
    // traced it as black.
    expect(fillAt(svg, 5, 5)).toBeNull();
    expect(fillAt(svg, 60, 70)).toBeNull();
    // The bar is traced (in black and white, its outline: the dark is local).
    expect(fillAt(svg, preset === 'sketch' ? 81 : 95, 40)).not.toBeNull();
  });

  it('traces a mostly covered pixel as the color it shows, leaves a mostly clear one out', () => {
    const rgba = picture(120, 80, (x, y) =>
      x < 60
        ? [230, 120, 40, TRACE_ALPHA + 60]
        : y < 40
          ? [20, 40, 220, TRACE_ALPHA - 60]
          : [20, 40, 220, 255],
    );
    const svg = trace(rgba, 120, 80, { preset: 'logo', colors: 4 });
    expect(distance(fillAt(svg, 30, 40) ?? '', [230, 120, 40])).toBeLessThan(8);
    expect(fillAt(svg, 90, 15)).toBeNull();
    expect(distance(fillAt(svg, 90, 65) ?? '', [20, 40, 220])).toBeLessThan(8);
  });

  it('gives the photo preset the color the clear is, taken out after', () => {
    const input = traceInput(picture(120, 80, cutOut), {
      preset: 'photo',
      colors: 4,
    });
    expect(input.drop).toMatch(/^#[0-9a-f]{6}$/);
    expect(input.options.palette).toContain(input.drop);
    expect(input.options.maxColors).toBeUndefined();
    // Nothing clear: nothing to take out.
    const whole = traceInput(
      picture(20, 20, () => [9, 9, 9, 255]),
      {
        preset: 'photo',
      },
    );
    expect(whole.drop).toBeNull();
  });
});

describe('tracePalette', () => {
  const FLAT = picture(60, 40, (x, y) =>
    x < 30
      ? [255, 255, 255, 255]
      : y < 10
        ? [220, 20, 20, 255]
        : [20, 40, 220, 255],
  );

  it("is a flat picture's colors, most used first", () => {
    expect(tracePalette(FLAT, 6)).toEqual(['#ffffff', '#1428dc', '#dc1414']);
    expect(tracePalette(FLAT, 2)).toHaveLength(2);
  });

  it('is the same each time, and empty for a clear picture', () => {
    const noisy = picture(80, 80, (x, y) => [x * 3, y * 3, 128, 255], 20);
    expect(tracePalette(noisy, 8)).toEqual(tracePalette(noisy, 8));
    expect(tracePalette(noisy, 8)).toHaveLength(8);
    expect(
      tracePalette(
        picture(10, 10, () => [0, 0, 0, 0]),
        4,
      ),
    ).toEqual([]);
  });
});

describe('withoutFill', () => {
  it('takes out the paths of one fill, in any case', () => {
    const svg = `<svg><path d="M0,0L1,0Z" fill="#00FFFF" transform="translate(1,1)"/>
<path d="M0,0L2,0Z" fill="#DC1414"/>
<path d="M0,0L3,0Z" fill="#00ffff"/>
</svg>`;
    const left = withoutFill(svg, '#00ffff');
    expect(left).toContain('#DC1414');
    expect(left).not.toMatch(/00ffff/i);
  });
});
