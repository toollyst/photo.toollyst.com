/*
 * Photoshop's Render filters: clouds (Difference Clouds is the same with
 * the Difference blend), fibers, lens flare and lighting effects. Places
 * and sizes are shares of the picture, and the noise is read at points in
 * those shares, so a preview matches the full photo. Pure, on RGBA bytes
 * in place.
 */

import { byteOfLinear, LINEAR_OF_BYTE } from '../core/color/color-space';

type Rgb = readonly [number, number, number];

/** A repeatable pseudo-random 0–1 for a lattice point and seed. */
function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth value noise, 0–1. */
function noise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = fade(x - x0);
  const ty = fade(y - y0);
  const a = hash(x0, y0, seed);
  const b = hash(x0 + 1, y0, seed);
  const c = hash(x0, y0 + 1, seed);
  const d = hash(x0 + 1, y0 + 1, seed);
  const top = a + (b - a) * tx;
  const bottom = c + (d - c) * tx;
  return top + (bottom - top) * ty;
}

/** Fractal noise: `octaves` layers, each twice as fine and half as strong. */
export function fractal(
  x: number,
  y: number,
  octaves: number,
  seed: number,
  roughness = 0.5,
): number {
  let sum = 0;
  let weight = 1;
  let total = 0;
  let f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += noise(x * f, y * f, seed + o * 101) * weight;
    total += weight;
    weight *= roughness;
    f *= 2;
  }
  return sum / total;
}

export type CloudSettings = {
  /** The size of the biggest clouds, a share (%) of the shorter side. */
  size: number;
  /** 1–10 layers of finer detail. */
  detail: number;
  /** 0–100: how strongly the fine detail shows. */
  roughness: number;
  seed: number;
  from: Rgb;
  to: Rgb;
  /** Fibers: streaks down the picture instead of round clouds. */
  fibers: boolean;
};

/** Clouds (or fibers) between two colors, over the whole picture. */
export function clouds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  settings: CloudSettings,
): void {
  const short = Math.min(width, height);
  const cell = Math.max(1, (short * settings.size) / 100);
  const octaves = Math.max(1, Math.min(10, Math.round(settings.detail)));
  const rough = 0.3 + (settings.roughness / 100) * 0.5;
  const { from, to, seed } = settings;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / cell;
      const v = y / cell;
      // Fibers: stretched tall, and wobbled across by a second noise.
      let n = settings.fibers
        ? fractal(
            u * 4 + fractal(u, v / 8, 3, seed + 7) * 2,
            v / 6,
            octaves,
            seed,
            rough,
          )
        : fractal(u, v, octaves, seed, rough);
      // Spread the noise's middle out, as Photoshop's clouds fill the range.
      n = Math.max(0, Math.min(1, (n - 0.5) * 1.8 + 0.5));
      const i = (y * width + x) * 4;
      data[i] = from[0] + (to[0] - from[0]) * n;
      data[i + 1] = from[1] + (to[1] - from[1]) * n;
      data[i + 2] = from[2] + (to[2] - from[2]) * n;
      data[i + 3] = 255;
    }
  }
}

export type FlareLens = 'zoom' | 'prime35' | 'prime105' | 'movie';

export type FlareSettings = {
  /** The light's place, 0–1 of the width and height. */
  x: number;
  y: number;
  /** 10–300 %. */
  brightness: number;
  lens: FlareLens;
  color: Rgb;
};

/** The ghosts down the line from the light through the middle: place along it (1 at the light, −1 opposite), radius and strength. */
const GHOSTS: Record<FlareLens, [number, number, number][]> = {
  zoom: [
    [0.6, 0.03, 0.25],
    [0.3, 0.05, 0.15],
    [-0.1, 0.02, 0.3],
    [-0.4, 0.08, 0.12],
    [-0.7, 0.04, 0.2],
    [-1, 0.12, 0.08],
  ],
  prime35: [
    [0.4, 0.04, 0.2],
    [-0.3, 0.06, 0.15],
    [-0.8, 0.1, 0.1],
  ],
  prime105: [
    [0.2, 0.02, 0.3],
    [-0.5, 0.03, 0.25],
  ],
  // An anamorphic lens's ghosts are faint ovals, wide across.
  movie: [
    [0.45, 0.025, 0.05],
    [-0.3, 0.045, 0.035],
    [-0.75, 0.035, 0.045],
  ],
};

/** How much wider than tall a lens's ghosts are: an anamorphic lens squeezes them into ovals. */
const GHOST_STRETCH: Record<FlareLens, number> = {
  zoom: 1,
  prime35: 1,
  prime105: 1,
  movie: 1.8,
};

/** The cool cast of an anamorphic lens's streak and ghosts, per channel. */
const ANAMORPHIC = [0.72, 0.88, 1];

/** How far each channel's halo sits from the middle one: red outside, blue inside, as glass splits it. */
const HALO_SPLIT = [0.06, 0, -0.06];

/**
 * A flare's parts over a `width` × `height` picture, in pixels: the
 * light's place, its color in linear light, each ghost's center, radius
 * (a share of the short side) and strength, and the lens's halo and
 * streak. Both engines draw the flare from these.
 */
export function flareParts(
  width: number,
  height: number,
  settings: FlareSettings,
) {
  const lx = settings.x * width;
  const ly = settings.y * height;
  const cx = width / 2;
  const cy = height / 2;
  const anamorphic = settings.lens === 'movie';
  return {
    short: Math.min(width, height),
    diagonal: Math.hypot(width, height),
    lx,
    ly,
    power: settings.brightness / 100,
    color: settings.color.map((c) => LINEAR_OF_BYTE[Math.round(c)]),
    ghosts: GHOSTS[settings.lens].map(([along, radius, strength]) => ({
      x: cx + (lx - cx) * along,
      y: cy + (ly - cy) * along,
      radius,
      strength,
    })),
    stretch: GHOST_STRETCH[settings.lens],
    anamorphic,
    /** The streak and ghosts' cast per channel. */
    cast: anamorphic ? ANAMORPHIC : [1, 1, 1],
    halo: anamorphic ? 0 : settings.lens === 'prime105' ? 0.06 : 0.1,
    haloSplit: HALO_SPLIT,
  };
}

/**
 * A lens flare added as light: a glow, a halo split into its colors, ghosts;
 * a movie prime (anamorphic) has no halo but a long cool streak, and oval
 * ghosts.
 */
export function lensFlare(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  settings: FlareSettings,
): void {
  const {
    short,
    diagonal,
    lx,
    ly,
    power,
    color,
    ghosts,
    stretch,
    anamorphic,
    halo,
  } = flareParts(width, height, settings);
  const light = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - lx;
      const dy = y - ly;
      const d = Math.hypot(dx, dy) / short;
      // The hot core and its glow: white light, the same in every channel.
      const glow =
        0.9 * Math.exp(-((d / 0.02) ** 2)) + 0.35 * Math.exp(-d / 0.08);
      // Ghosts (and an anamorphic lens's streak) take its cast.
      let cast = 0;
      if (anamorphic) {
        const along = Math.abs(dx) / diagonal;
        const across = dy / short;
        cast +=
          0.4 * Math.exp(-((across / 0.004) ** 2)) * Math.exp(-along / 0.25) +
          0.08 * Math.exp(-((across / 0.02) ** 2)) * Math.exp(-along / 0.35);
      }
      for (const { x: gx, y: gy, radius, strength } of ghosts) {
        const g = Math.hypot((x - gx) / stretch, y - gy) / short;
        // A disc with a soft rim.
        cast +=
          strength * Math.max(0, Math.min(1, (radius - g) / (radius * 0.25)));
      }
      let any = glow + cast;
      for (let c = 0; c < 3; c++) {
        let ring = 0;
        if (halo) {
          const r = halo * (1 + HALO_SPLIT[c]);
          ring = 0.07 * Math.exp(-(((d - r) / 0.01) ** 2));
        }
        light[c] =
          (glow + ring + cast * (anamorphic ? ANAMORPHIC[c] : 1)) * power;
        any += ring;
      }
      if (any * power < 1e-4) continue;
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const under = LINEAR_OF_BYTE[data[i + c]];
        // Screened on in light, so it brightens without clipping hard.
        data[i + c] = byteOfLinear(
          1 - (1 - under) * (1 - Math.min(1, light[c] * color[c])),
        );
      }
    }
  }
}

export type LightKind = 'spot' | 'point' | 'infinite';

export type LightingSettings = {
  kind: LightKind;
  /** The light's place, 0–1; for an infinite light, where it points from. */
  x: number;
  y: number;
  /** Spot: the place it points at. */
  toX: number;
  toY: number;
  /** Spot: half the cone's width, degrees; point: its reach, a share (%) of the shorter side. */
  spread: number;
  /** 0–200 %. */
  intensity: number;
  /** −100–100: light everywhere, before the lamp. */
  ambience: number;
  color: Rgb;
  /** 0–100: how much the picture's brightness raises its surface. */
  height: number;
};

/**
 * The lamp over a `width` × `height` picture, in pixels: its place and
 * height, where a spot aims and its cone, a point's reach, an infinite
 * light's direction, and the light everywhere. Both engines light from
 * these.
 */
export function lightingParts(
  width: number,
  height: number,
  settings: LightingSettings,
) {
  const short = Math.min(width, height);
  const lx = settings.x * width;
  const ly = settings.y * height;
  // The lamp stands half the short side above the picture.
  const lz = short * 0.5;
  const aimX = settings.toX * width - lx;
  const aimY = settings.toY * height - ly;
  const aimLength = Math.hypot(aimX, aimY, lz);
  const aim = [aimX / aimLength, aimY / aimLength, -lz / aimLength];
  const cone = Math.cos(
    (Math.max(1, Math.min(89, settings.spread)) * Math.PI) / 180,
  );
  const reach = (short * Math.max(1, settings.spread)) / 100;
  // An infinite light falls from the lamp's side at 45°.
  const sun = (() => {
    const dx = settings.x - 0.5;
    const dy = settings.y - 0.5;
    const flat = Math.hypot(dx, dy);
    if (flat === 0) return [0, 0, 1];
    const s = Math.SQRT1_2;
    // From the lamp's side of the picture, 45° up.
    return [(dx / flat) * s, (dy / flat) * s, s];
  })();
  return {
    /** How far the brightness raises the surface. */
    bump: (settings.height / 100) * 6,
    lx,
    ly,
    lz,
    aim,
    cone,
    reach,
    sun,
    ambient: 0.5 + settings.ambience / 200,
    power: settings.intensity / 100,
    color: settings.color.map((c) => c / 255),
  };
}

/**
 * Lighting effects: a lamp over the picture, its surface raised by its
 * brightness (a bump map), lit with Lambert's law. Ambience is the light
 * that is everywhere.
 */
export function lighting(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  settings: LightingSettings,
): void {
  const lumaOf = new Float32Array(width * height);
  for (let p = 0; p < lumaOf.length; p++) {
    lumaOf[p] =
      (0.299 * data[p * 4] +
        0.587 * data[p * 4 + 1] +
        0.114 * data[p * 4 + 2]) /
      255;
  }
  const lumaAt = (x: number, y: number) =>
    lumaOf[
      Math.min(height - 1, Math.max(0, y)) * width +
        Math.min(width - 1, Math.max(0, x))
    ];
  const { bump, lx, ly, lz, aim, cone, reach, sun, ambient, power, color } =
    lightingParts(width, height, settings);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // The surface's normal from its slope.
      const sx = (lumaAt(x + 1, y) - lumaAt(x - 1, y)) * bump;
      const sy = (lumaAt(x, y + 1) - lumaAt(x, y - 1)) * bump;
      const n = Math.hypot(sx, sy, 1);
      const nx = -sx / n;
      const ny = -sy / n;
      const nz = 1 / n;
      let lit: number;
      if (settings.kind === 'infinite') {
        lit = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
      } else {
        const tx = lx - x;
        const ty = ly - y;
        const length = Math.hypot(tx, ty, lz);
        const dx = tx / length;
        const dy = ty / length;
        const dz = lz / length;
        lit = Math.max(0, nx * dx + ny * dy + nz * dz);
        if (settings.kind === 'spot') {
          // Inside the cone, fading over its outer fifth.
          const along = -(dx * aim[0] + dy * aim[1] + dz * aim[2]);
          const t = (along - cone) / ((1 - cone) * 0.2);
          lit *= Math.max(0, Math.min(1, t));
        } else {
          const flat = Math.hypot(tx, ty) / reach;
          lit *= Math.max(0, 1 - flat * flat);
        }
      }
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const gain = ambient + lit * power * color[c];
        data[i + c] = data[i + c] * gain;
      }
    }
  }
}
