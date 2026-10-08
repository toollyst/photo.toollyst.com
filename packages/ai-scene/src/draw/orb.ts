// The orb, ported from the frozen Dots prototype (v8): a shell of soft
// light points, brightest at the rim, with patches lifting off like small
// solar flares, a wide aura in its own colours and a glow inside the shell
// from the upper left, as if the ball were glass. Two smaller shells turn
// inside it and a soft light sits at its heart, so the middle is full
// rather than hollow. And the dock's small orb (the Orb board): a few dots
// on a golden spiral, tilted, coloured at the rim, grey while asleep. The
// colours are the theme's (`ScenePalette`).

import { motion } from '../motion';
import {
  hueAt,
  mix,
  type Rgb,
  rgba,
  rimColor,
  type ScenePalette,
} from '../palette';
import { sprite } from './sprites';

type Shell = {
  n: number;
  /** Unit directions, x y z. */
  P: Float32Array;
  /** Each point's size, about 1. */
  Z: Float32Array;
  /** Each point's twinkle phase. */
  F: Float32Array;
};

/**
 * `n` points on a golden spiral, nudged a little in size, so the surface
 * reads as dust in light rather than a pattern of holes. Seeded: the same
 * every time.
 */
function shell(n: number, seed: number, offset = 0): Shell {
  const P = new Float32Array(n * 3);
  const Z = new Float32Array(n);
  const F = new Float32Array(n);
  const ga = Math.PI * (3 - Math.sqrt(5));
  let state = seed;
  const rnd = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = ga * i + offset;
    P[i * 3] = Math.cos(th) * r;
    P[i * 3 + 1] = y;
    P[i * 3 + 2] = Math.sin(th) * r;
    Z[i] = 0.9 + rnd() * 0.2;
    F[i] = rnd() * Math.PI * 2;
  }
  return { n, P, Z, F };
}

const OUTER = shell(1000, 7);
/** The shells inside, by radius: fewer and fainter, nearer the heart. */
const INNER: readonly (readonly [Shell, number])[] = [
  [shell(420, 11, 1.3), 0.66],
  [shell(150, 23, 2.1), 0.36],
];

function rotator(spin: number, t: number) {
  const ax = 0.42 + 0.12 * Math.sin(t * 0.23);
  return {
    cy: Math.cos(spin),
    sy: Math.sin(spin),
    cx: Math.cos(ax),
    sx: Math.sin(ax),
  };
}

type Rotation = ReturnType<typeof rotator>;

/** A point turned into view: x, y on screen and how much it faces us. */
function turn(ro: Rotation, x: number, y: number, z: number) {
  const x1 = x * ro.cy + z * ro.sy;
  const z1 = -x * ro.sy + z * ro.cy;
  return { x: x1, y: y * ro.cx - z1 * ro.sx, z: y * ro.sx + z1 * ro.cx };
}

/** The aura, the light at the heart and the glass glow. */
function light(
  context: CanvasRenderingContext2D,
  palette: ScenePalette,
  cx: number,
  cy: number,
  R: number,
  t: number,
  level: number,
  asleep: boolean,
) {
  const tint = (at: number): Rgb =>
    asleep ? mix(hueAt(palette, at), palette.asleep, 0.8) : hueAt(palette, at);
  // On light the colour lies over the page, so it needs less to show.
  const k = palette.glow ? 1 : 0.7;
  if (!asleep) {
    const aura = context.createRadialGradient(cx, cy, R * 0.7, cx, cy, R * 2);
    aura.addColorStop(0, rgba(tint(t * 0.03 + 0.1), (0.05 + level * 0.05) * k));
    aura.addColorStop(1, rgba(tint(t * 0.03 + 0.1), 0));
    context.fillStyle = aura;
    context.fillRect(cx - R * 2, cy - R * 2, R * 4, R * 4);
  }
  context.globalCompositeOperation = palette.glow ? 'lighter' : 'source-over';
  // The heart: a soft light filling the middle of the ball.
  const heart = context.createRadialGradient(cx, cy, 0, cx, cy, R * 0.85);
  const strong = asleep ? 0.45 : 1;
  heart.addColorStop(
    0,
    rgba(tint(t * 0.03), (0.26 + level * 0.1) * k * strong),
  );
  heart.addColorStop(0.5, rgba(tint(t * 0.03 + 0.1), 0.09 * k * strong));
  heart.addColorStop(1, rgba(tint(t * 0.03 + 0.1), 0));
  context.fillStyle = heart;
  context.beginPath();
  context.arc(cx, cy, R, 0, Math.PI * 2);
  context.fill();
  if (!asleep) {
    const lx = cx - R * 0.38;
    const ly = cy - R * 0.42;
    const glass = context.createRadialGradient(lx, ly, 0, cx, cy, R);
    glass.addColorStop(
      0,
      rgba(tint(t * 0.03 + 0.3), (0.09 + level * 0.06) * k),
    );
    glass.addColorStop(0.55, rgba(tint(t * 0.03 + 0.55), 0.035 * k));
    glass.addColorStop(1, rgba(tint(t * 0.03 + 0.55), 0));
    context.fillStyle = glass;
    context.beginPath();
    context.arc(cx, cy, R, 0, Math.PI * 2);
    context.fill();
  }
  context.globalCompositeOperation = 'source-over';
}

export type OrbLook = {
  /** Asleep (not connected, its app closed): grey and faded. */
  asleep: boolean;
  /** How loud it is: the voice, or a little when quiet. */
  level: number;
  /** Device pixels per CSS pixel. */
  px: number;
  /** The theme's colours. */
  palette: ScenePalette;
};

/** The orb of radius R (device px) centred at cx, cy, as `motion` is now. */
export function drawOrb(
  context: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  { asleep, level, px, palette }: OrbLook,
) {
  const t = motion.clock;
  const now = motion.last;
  const fade = asleep ? 0.7 : 1;
  light(context, palette, cx, cy, R, t, level, asleep);
  const ro = rotator(motion.spin, t);
  const live = motion.flares.map((flare) => {
    const age = Math.min(1, Math.max(0, (now - flare.t0) / flare.dur));
    return [
      flare.d,
      flare.amp * Math.sin(Math.PI * age) ** 2,
      flare.k,
    ] as const;
  });
  const dotScale = Math.min(1.5, R / (105 * px));
  // On light, colour lies over the page and nothing adds up: the dots need
  // more of it.
  const ink = palette.glow ? 1.25 : 1.7;
  const grow = 1.2;
  // Colour by where a dot is seen around the ball (as the small orb's rim),
  // a little by where it sits on it: wide calm bands, not confetti.
  const hueOf = (x: number, y: number, y0: number) =>
    Math.atan2(y, x) / (Math.PI * 2) + y0 * 0.08 + t * 0.03;

  /** The outer shell's back half (`back`) or front half. */
  const outer = (back: boolean) => {
    const { P, Z, F } = OUTER;
    for (let i = 0; i < OUTER.n; i++) {
      const x0 = P[i * 3] as number;
      const y0 = P[i * 3 + 1] as number;
      const z0 = P[i * 3 + 2] as number;
      let lift = 0;
      for (const [d, a, k] of live) {
        const c = x0 * d[0] + y0 * d[1] + z0 * d[2];
        if (c > 0.55) lift += a * Math.exp(-(1 - c) * k);
      }
      const wob =
        Math.sin(x0 * 4 + t * 0.8) * Math.sin(y0 * 3 - t * 0.6) * 0.012;
      const r = R * (1 + wob + lift);
      const p = turn(ro, x0 * r, y0 * r, z0 * r);
      const nz = p.z / r;
      if (nz < 0 !== back) continue;
      const rim = 1 - Math.abs(nz);
      const hot = Math.min(1, lift * 9);
      const twinkle = 0.9 + 0.1 * Math.sin(t * 0.8 + (F[i] as number));
      // Brightest at the rim, where the points line up into a smooth edge;
      // across the face, enough to read as a ball.
      const a =
        (0.18 + 0.72 * rim ** 2) *
          (nz > 0 ? 1 + 0.5 * nz : 0.4) *
          twinkle *
          (0.85 + 0.3 * level) +
        hot * 0.35;
      const size =
        (0.6 + 0.35 * rim + 0.2 * Math.max(0, nz)) *
        (Z[i] as number) *
        px *
        dotScale *
        (1 + hot * 0.4);
      context.globalAlpha = Math.min(1, a * ink) * fade;
      sprite(
        context,
        palette,
        hueOf(p.x, p.y, y0),
        asleep ? 'asleep' : rim > 0.55 ? 'rim' : 'face',
        cx + p.x,
        cy + p.y,
        size * 1.9 * grow,
      );
    }
  };

  context.globalCompositeOperation = palette.glow ? 'lighter' : 'source-over';
  outer(true);
  // The shells inside, turning with the ball: denser toward its heart.
  for (const [{ n, P, Z, F }, scale] of INNER) {
    for (let i = 0; i < n; i++) {
      const x0 = P[i * 3] as number;
      const y0 = P[i * 3 + 1] as number;
      const z0 = P[i * 3 + 2] as number;
      const r = R * scale;
      const p = turn(ro, x0 * r, y0 * r, z0 * r);
      const nz = p.z / r;
      const twinkle = 0.85 + 0.15 * Math.sin(t * 0.9 + (F[i] as number));
      const a =
        (0.22 + 0.2 * (1 - scale)) *
        (nz > 0 ? 1 + 0.4 * nz : 0.55) *
        twinkle *
        (0.85 + 0.3 * level);
      context.globalAlpha = Math.min(1, a * ink) * fade;
      sprite(
        context,
        palette,
        hueOf(p.x, p.y, y0) + 0.06,
        asleep ? 'asleep' : 'face',
        cx + p.x,
        cy + p.y,
        (0.55 + 0.2 * Math.max(0, nz)) *
          (Z[i] as number) *
          px *
          dotScale *
          1.9 *
          grow,
      );
    }
  }
  outer(false);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

/** One dot of the small orb, in its own box (0…size). */
export type SmallDot = {
  x: number;
  y: number;
  /** Diameter. */
  s: number;
  color: string;
  opacity: number;
  z: number;
};

/**
 * The small orb's dots, back to front, at `spin` radians: 72 (140 above
 * 48 px) on a golden spiral, tilted toward the viewer.
 */
export function smallOrbDots(
  palette: ScenePalette,
  size: number,
  spin: number,
  awake: boolean,
): SmallDot[] {
  const N = size > 48 ? 140 : 72;
  const R = size * 0.41;
  const C = size / 2;
  const tilt = -0.38;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const unit = size / 32;
  const dots: SmallDot[] = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N;
    const r = Math.sqrt(1 - y * y);
    const phi = i * golden + spin;
    const x = Math.cos(phi) * r;
    const z = Math.sin(phi) * r;
    const y2 = y * Math.cos(tilt) - z * Math.sin(tilt);
    const z2 = y * Math.sin(tilt) + z * Math.cos(tilt);
    const depth = (z2 + 1) / 2;
    const rim = Math.min(1, Math.sqrt(x * x + y2 * y2));
    let deg = (Math.atan2(y2, x) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    const rgb = awake
      ? mix(palette.face, rimColor(palette, deg), rim ** 1.6)
      : palette.asleep;
    const s = (0.9 + 1.4 * depth) * Math.min(unit, 1.6);
    dots.push({
      x: C + x * R,
      y: C - y2 * R,
      s,
      color: `rgb(${rgb.join(',')})`,
      opacity: awake ? 0.2 + 0.8 * depth : 0.12 + 0.38 * depth,
      z: z2,
    });
  }
  return dots.sort((a, b) => a.z - b.z);
}

/** Draws the small orb into a canvas of `size` CSS px at `px` device px each. */
export function drawSmallOrb(
  context: CanvasRenderingContext2D,
  palette: ScenePalette,
  size: number,
  px: number,
  spin: number,
  awake: boolean,
) {
  for (const dot of smallOrbDots(palette, size, spin, awake)) {
    context.globalAlpha = dot.opacity;
    context.fillStyle = dot.color;
    context.beginPath();
    context.arc(dot.x * px, dot.y * px, (dot.s / 2) * px, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
}
