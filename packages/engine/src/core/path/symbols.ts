import { type Rgb, rgbOfHex } from '../color/color-space';

/*
 * Illustrator's symbol sets: copies of one artwork (a symbol), each its own
 * place, size, turn, see-through and tint, sprayed along a stroke (the
 * Symbol Sprayer) and pushed about by the symbolism tools (shifter,
 * scruncher, sizer, spinner, stainer, screener). Places are 0–1 of the
 * set's box, sizes % of its shorter side, so moving or scaling the box
 * moves and scales them all. Pure: the numbers only; drawing them is the
 * `symbols` layer's.
 */

/** One copy of the symbol in a set. */
export type SymbolInstance = {
  /** Its middle, 0–1 across and down the set's box. */
  x: number;
  y: number;
  /** Its height, % of the box's shorter side. */
  size: number;
  /** Degrees, clockwise. */
  rotation: number;
  /** 0–100. */
  opacity: number;
  /** Stained toward this color (`#rrggbb`) by `tintAmount` (0–100), its light kept. */
  tint?: string;
  tintAmount?: number;
};

const round4 = (n: number) => Math.round(n * 10000) / 10000;
const clamp = (n: number, low: number, high: number) =>
  Math.min(high, Math.max(low, n));
const HEX = /^#[0-9a-f]{6}$/i;

/** Instances as the prop keeps them: in range, as many as given. */
export function normalizeSymbols(value: readonly unknown[]): SymbolInstance[] {
  const out: SymbolInstance[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const { x, y, size } = raw;
    if (![x, y, size].every((n) => typeof n === 'number' && Number.isFinite(n)))
      continue;
    const rotation = Number(raw.rotation ?? 0);
    const opacity = Number(raw.opacity ?? 100);
    const instance: SymbolInstance = {
      x: round4(clamp(x as number, -1, 2)),
      y: round4(clamp(y as number, -1, 2)),
      size: round4(clamp(size as number, 0.1, 400)),
      rotation: Number.isFinite(rotation)
        ? round4((((rotation % 360) + 540) % 360) - 180)
        : 0,
      opacity: Number.isFinite(opacity)
        ? Math.round(clamp(opacity, 0, 100))
        : 100,
    };
    const amount = Number(raw.tintAmount ?? 0);
    if (
      typeof raw.tint === 'string' &&
      HEX.test(raw.tint) &&
      Number.isFinite(amount) &&
      amount > 0
    ) {
      instance.tint = raw.tint.toLowerCase();
      instance.tintAmount = Math.round(clamp(amount, 0, 100));
    }
    out.push(instance);
  }
  return out;
}

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * A color stained toward `tint` by `amount` (0–1), as the Symbol Stainer
 * does: the tint's hue and colorfulness at the color's own lightness.
 */
export function stainRgb(color: Rgb, tint: Rgb, amount: number): Rgb {
  if (!(amount > 0)) return color;
  const light = luma(color);
  const own = luma(tint);
  // The tint's color around the color's light, less colorful where it
  // would leave 0–255: the light stays exact.
  let reach = 1;
  for (const c of tint) {
    const d = c - own;
    if (d > 1e-9) reach = Math.min(reach, (255 - light) / d);
    if (d < -1e-9) reach = Math.min(reach, light / -d);
  }
  const k = clamp(amount, 0, 1);
  return color.map((c, i) => {
    const stained = light + (tint[i] - own) * Math.max(0, reach);
    return c + (stained - c) * k;
  }) as Rgb;
}

/**
 * RGBA bytes stained toward `tint` by `amount` (0–1), in place: each
 * pixel that shows as `stainRgb` stains its color, no array made for it (a
 * symbol's picture is millions of them).
 */
export function stainPixels(
  data: Uint8ClampedArray,
  tint: Rgb,
  amount: number,
) {
  if (!(amount > 0)) return;
  const own = luma(tint);
  const [dr, dg, db] = tint.map((c) => c - own);
  // The channel that leaves 0–255 first on its way to the tint, each way.
  const up = Math.max(dr, dg, db);
  const down = Math.min(dr, dg, db);
  const k = clamp(amount, 0, 1);
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let reach = 1;
    if (up > 1e-9) reach = Math.min(reach, (255 - light) / up);
    if (down < -1e-9) reach = Math.min(reach, light / -down);
    if (reach < 0) reach = 0;
    data[i] = r + (light + dr * reach - r) * k;
    data[i + 1] = g + (light + dg * reach - g) * k;
    data[i + 2] = b + (light + db * reach - b) * k;
  }
}

/** `stainRgb` for an instance's tint; the color as it is with none. */
export function stainOf(
  instance: SymbolInstance,
): ((color: Rgb) => Rgb) | null {
  if (!instance.tint || !instance.tintAmount) return null;
  const tint = rgbOfHex(instance.tint);
  const amount = instance.tintAmount / 100;
  return (color) => stainRgb(color, tint, amount);
}

/** A seeded random number: the same spray gives the same set. */
function random(seed: number) {
  let s = (Math.floor(seed) * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** A brush's stroke over the set: its points and radius in pixels of the box (its middle 0, 0 at the top left). */
export type SymbolStroke = {
  points: { x: number; y: number }[];
  radius: number;
};

/** The set's box in pixels, to measure in. */
export type SymbolBox = { width: number; height: number };

/** How much a brush at `at` reaches an instance: 1 in its middle, 0 at its edge. */
function reach(
  instance: SymbolInstance,
  at: { x: number; y: number },
  radius: number,
  box: SymbolBox,
) {
  const d = Math.hypot(
    instance.x * box.width - at.x,
    instance.y * box.height - at.y,
  );
  if (d >= radius) return 0;
  const t = 1 - (d / radius) ** 2;
  return t * t;
}

export type SprayOptions = {
  /** Copies per brush's width of stroke: 1–10, as Illustrator's density. */
  density: number;
  /** Their height, % of the box's shorter side. */
  size: number;
  /** 0–100 % bigger or smaller, at random. */
  sizeVary?: number;
  /** Degrees turned either way, at random; or along the stroke. */
  rotationVary?: number;
  alongStroke?: boolean;
  seed?: number;
};

/**
 * The Symbol Sprayer: copies laid along a stroke, scattered within its
 * brush, `density` of them a brush's width apart, after the ones there
 * (as many as the stroke lays).
 */
export function spraySymbols(
  instances: readonly SymbolInstance[],
  stroke: SymbolStroke,
  box: SymbolBox,
  options: SprayOptions,
): SymbolInstance[] {
  const { points, radius } = stroke;
  const out = [...instances];
  if (!points.length || !(radius > 0)) return out;
  const next = random(options.seed ?? 1);
  const gap = (radius * 2) / clamp(options.density, 1, 10);
  const vary = clamp(options.sizeVary ?? 0, 0, 100) / 100;
  const turn = clamp(options.rotationVary ?? 0, 0, 180);
  const place = (at: { x: number; y: number }, heading: number) => {
    const angle = next() * Math.PI * 2;
    const far = Math.sqrt(next()) * radius * 0.8;
    const x = at.x + Math.cos(angle) * far;
    const y = at.y + Math.sin(angle) * far;
    const rotation =
      (options.alongStroke ? (heading * 180) / Math.PI : 0) +
      (next() * 2 - 1) * turn;
    out.push(
      normalizeSymbols([
        {
          x: x / box.width,
          y: y / box.height,
          size: options.size * (1 + (next() * 2 - 1) * vary),
          rotation,
          opacity: 100,
        },
      ])[0],
    );
  };
  // One where the stroke starts, then one every `gap` along it.
  let left = 0;
  place(points[0], 0);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const heading = Math.atan2(b.y - a.y, b.x - a.x);
    let walked = gap - left;
    while (walked <= length) {
      const t = walked / length;
      place({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, heading);
      walked += gap;
    }
    left = (left + length) % gap;
  }
  return out;
}

/** The symbolism tools: what a stroke over a set does to the copies under it. */
export type SymbolismTool =
  | 'shift'
  | 'scrunch'
  | 'size'
  | 'spin'
  | 'stain'
  | 'screen'
  | 'remove';

export const SYMBOLISM_TOOLS: readonly SymbolismTool[] = [
  'shift',
  'scrunch',
  'size',
  'spin',
  'stain',
  'screen',
  'remove',
];

export type SymbolismOptions = {
  /** 1–10, how hard each point of the stroke works, as Illustrator's intensity. */
  intensity: number;
  /** The other way: apart, smaller, back to clear, less tint (Alt in Illustrator). */
  reverse?: boolean;
  /** The stainer's color. */
  color?: string;
};

/**
 * A symbolism tool's stroke over a set: each point of it works on the
 * copies under its brush, the most in its middle. Shift pushes them the
 * way the stroke goes; scrunch pulls them together (apart, reversed); size
 * grows them (shrinks); spin turns them the way the stroke goes; stain
 * tints them toward `color` (back, reversed); screen fades them (back);
 * remove takes the ones under it out.
 */
export function symbolism(
  instances: readonly SymbolInstance[],
  tool: SymbolismTool,
  stroke: SymbolStroke,
  box: SymbolBox,
  options: SymbolismOptions,
): SymbolInstance[] {
  const { points, radius } = stroke;
  let out = instances.map((each) => ({ ...each }));
  if (!points.length || !(radius > 0)) return out;
  const power = clamp(options.intensity, 1, 10) / 10;
  const sign = options.reverse ? -1 : 1;
  if (tool === 'remove') {
    return out.filter(
      (each) => !points.some((at) => reach(each, at, radius, box) > 0.05),
    );
  }
  points.forEach((at, i) => {
    const before = points[i - 1] ?? at;
    const after = points[i + 1] ?? at;
    const dx = (after.x - before.x) / 2;
    const dy = (after.y - before.y) / 2;
    const heading = Math.atan2(dy, dx);
    out = out.map((each) => {
      const w = reach(each, at, radius, box) * power;
      if (!w) return each;
      switch (tool) {
        case 'shift':
          return {
            ...each,
            x: round4(each.x + (dx * w) / box.width),
            y: round4(each.y + (dy * w) / box.height),
          };
        case 'scrunch': {
          const k = 0.15 * w * sign;
          return {
            ...each,
            x: round4(each.x + (at.x / box.width - each.x) * k),
            y: round4(each.y + (at.y / box.height - each.y) * k),
          };
        }
        case 'size':
          return {
            ...each,
            size: round4(clamp(each.size * (1 + 0.1 * w * sign), 0.1, 400)),
          };
        case 'spin': {
          if (!dx && !dy) return each;
          const want = (heading * 180) / Math.PI;
          const diff = ((want - each.rotation + 540) % 360) - 180;
          return {
            ...each,
            rotation: round4(each.rotation + diff * w * 0.3),
          };
        }
        case 'stain': {
          const color =
            options.color && HEX.test(options.color)
              ? options.color.toLowerCase()
              : each.tint;
          if (!color) return each;
          const amount = clamp(
            (each.tint === color ? (each.tintAmount ?? 0) : 0) + 10 * w * sign,
            0,
            100,
          );
          const { tint: _t, tintAmount: _a, ...rest } = each;
          return amount > 0
            ? { ...rest, tint: color, tintAmount: Math.round(amount) }
            : rest;
        }
        case 'screen':
          return {
            ...each,
            opacity: Math.round(clamp(each.opacity - 10 * w * sign, 0, 100)),
          };
      }
      return each;
    });
  });
  return out;
}
