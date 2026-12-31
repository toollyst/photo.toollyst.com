import type { PathData, PathXY } from '../core/path/vector-path';
import { inkShares, type Shares, sharesOf, toneShares } from './colors';
import { kindOf, type Pixels } from './kind';
import {
  speckOf,
  TRACE_COLORS,
  type TracePreset,
  type TraceSettings,
  traceScale,
  traceTolerance,
} from './settings';
import { shapesOf, type TracedShape } from './shapes';

/*
 * A picture traced: how much of each pixel is which color (`colors.ts`),
 * each color's outlines (`contour.ts`) and the few curves that say them
 * (`fit.ts`), the lowest color first (`shapes.ts`). Pure.
 */

/** A trace: its shapes, in pixels of the picture, the lowest first. */
export type TracedPicture = {
  /** What it was traced as. */
  preset: TracePreset;
  width: number;
  height: number;
  shapes: TracedShape[];
};

/** Alpha from which a pixel is traced (as a whole pixel), out of 255. */
const ALPHA = 128;

/** The pixels, each clear or whole: what is half clear or more is left out. */
function whole({ data, width, height }: Pixels): Uint8Array {
  if (data.length !== width * height * 4) {
    throw new Error('The picture is not as large as it says.');
  }
  const out = new Uint8Array(data);
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] < ALPHA) out.fill(0, i, i + 4);
    else out[i + 3] = 255;
  }
  return out;
}

/** Pixels made fewer, each the mean of those in its place. */
export function fewer(picture: Pixels, scale: number): Pixels {
  if (scale >= 1) return picture;
  const { data, width, height } = picture;
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const out = new Uint8Array(w * h * 4);
  const row = new Float32Array(w * 4);
  for (let y = 0; y < h; y++) {
    const [top, bottom] = [(y * height) / h, ((y + 1) * height) / h];
    row.fill(0);
    let tall = 0;
    for (
      let Y = Math.floor(top);
      Y < Math.min(height, Math.ceil(bottom));
      Y++
    ) {
      const down = Math.min(bottom, Y + 1) - Math.max(top, Y);
      tall += down;
      for (let x = 0; x < w; x++) {
        const [left, right] = [(x * width) / w, ((x + 1) * width) / w];
        const last = Math.min(width, Math.ceil(right));
        for (let X = Math.floor(left); X < last; X++) {
          const k = down * (Math.min(right, X + 1) - Math.max(left, X));
          const i = 4 * (Y * width + X);
          const a = data[i + 3] * k;
          row[4 * x] += data[i] * a;
          row[4 * x + 1] += data[i + 1] * a;
          row[4 * x + 2] += data[i + 2] * a;
          row[4 * x + 3] += a;
        }
      }
    }
    const area = (tall * width) / w;
    for (let x = 0; x < w; x++) {
      const a = row[4 * x + 3];
      if (!a) continue;
      const i = 4 * (y * w + x);
      for (let c = 0; c < 3; c++) out[i + c] = row[4 * x + c] / a + 0.5;
      out[i + 3] = a / area + 0.5;
    }
  }
  return { width: w, height: h, data: out };
}

const scaled = (path: PathData, sx: number, sy: number): PathData => {
  const at = (p: PathXY) => ({ x: p.x * sx, y: p.y * sy });
  return path.map(({ closed, points }) => ({
    closed,
    points: points.map((p) => ({
      ...at(p),
      ...(p.in ? { in: at(p.in) } : {}),
      ...(p.out ? { out: at(p.out) } : {}),
    })),
  }));
};

/** A picture's colors, kept from one trace of it to the next. */
export type SeenPicture = {
  picture: Pixels;
  /** What they were found for. */
  of: string;
  width: number;
  height: number;
  shares: Shares;
};

/** Whether two pictures are the same, byte for byte. */
function isSame(a: Pixels, b: Pixels): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  const [p, q] = [a, b].map(
    ({ data }) =>
      new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4),
  );
  for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false;
  return true;
}

/**
 * Traces a picture; `status` says what it is doing. `last`: what an earlier
 * trace found, so the same picture with another detail is not looked at
 * again; what this one found is given to `keep`.
 */
export function traceOf(
  picture: Pixels,
  settings: TraceSettings,
  {
    status = () => {},
    last,
    keep,
  }: {
    status?: (message: string) => void;
    last?: SeenPicture | null;
    keep?: (seen: SeenPicture) => void;
  } = {},
): TracedPicture {
  const { width, height } = picture;
  const preset = settings.preset ?? kindOf(picture);
  const scale = traceScale(preset, width, height, settings.detail);
  const most = Math.round(
    Math.max(1, settings.colors ?? TRACE_COLORS[preset] ?? 1),
  );
  const of = `${preset} ${most} ${scale}`;
  let seen = last?.of === of && isSame(last.picture, picture) ? last : null;
  if (!seen) {
    status('Finding the colors…');
    const { data: smaller, ...size } = fewer(picture, scale);
    const rgba = whole({ data: smaller, ...size });
    const find =
      preset === 'sketch'
        ? inkShares
        : preset === 'logo'
          ? sharesOf
          : toneShares;
    const shares = find(rgba, size.width, size.height, most);
    seen = { picture, of, ...size, shares };
  }
  keep?.(seen);
  status('Tracing the shapes…');
  const speck = (settings.speck ?? speckOf(preset, width, height)) * scale;
  const shapes = shapesOf(seen.shares, seen.width, seen.height, {
    tolerance: traceTolerance(preset, settings.detail),
    speck: speck * speck,
  });
  const [sx, sy] = [width / seen.width, height / seen.height];
  return {
    preset,
    width,
    height,
    shapes:
      sx === 1 && sy === 1
        ? shapes
        : shapes.map(({ color, path }) => ({
            color,
            path: scaled(path, sx, sy),
          })),
  };
}
