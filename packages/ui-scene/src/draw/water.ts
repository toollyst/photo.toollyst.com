// The water along the bottom, ported from the frozen Dots prototype (v8):
// the workspace's own dot grid comes alive. The same 22 px grid as the
// board, so where the water ends it simply is the background again; the
// water is twice as fine (every other dot is a background dot, the ones
// between fade in with it). Swells roll across it, and a slow ring spreads
// where something lands. Colour and light only in an oval around the
// words; everywhere else the water stays a quiet grey. Its colours and
// strength are the theme's (`--orb-*` hues, `--water-*`): light over a
// photo, never strong.

import { motion } from '../motion';
import type { ScenePalette } from '../palette';
import { sprite } from './sprites';

/** The board's dot grid: 22 px apart, so the water's is 11. */
const GRID_STEP = 22;
const FINE = GRID_STEP / 2;

/** Where the water is drawn, in CSS px of the screen (the window). */
export type WaterView = {
  /** The screen's size. */
  width: number;
  height: number;
  /** The canvas's top-left on the screen. */
  left: number;
  top: number;
  /** Its size. */
  canvasWidth: number;
  canvasHeight: number;
  /** Where the dot grid starts (its first dot is half a step in). */
  gridLeft: number;
  gridTop: number;
  /** Device px per CSS px. */
  px: number;
};

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Draws the water risen `open` (0…1) as `motion` is now. */
export function drawWater(
  context: CanvasRenderingContext2D,
  view: WaterView,
  open: number,
  palette: ScenePalette,
) {
  const { width: vw, height: vh, left, top, px } = view;
  const t = motion.clock;
  const now = motion.last;
  const amp = 0.7 + 0.8 * motion.ribbon.amp;
  // The oval around the words: centred above the bottom, as wide as them
  // and tall enough for a sentence of a few lines over the steps.
  const fx = Math.min(720, vw - 32) * 0.7;
  const fcy = vh - 150;
  const fy = 230;
  const x0 = view.gridLeft + GRID_STEP / 2;
  const y0 = view.gridTop + GRID_STEP / 2;
  const bottom = top + view.canvasHeight;
  const right = left + view.canvasWidth;
  context.globalCompositeOperation = palette.glow ? 'lighter' : 'source-over';
  const first = Math.ceil((top - y0) / FINE);
  const firstX = Math.max(0, Math.ceil((left - FINE - x0) / FINE));
  for (let j = first; ; j++) {
    const y = y0 + j * FINE;
    if (y > Math.min(vh, bottom) + FINE) break;
    // Up from the bottom, 0…1 of the screen; 0 where the water meets the plain grid.
    const f = (vh - y) / vh;
    const env = smooth(0.54, 0.24, f) * open;
    if (env <= 0) continue;
    for (let i = firstX; ; i++) {
      const x = x0 + i * FINE;
      if (x > Math.min(vw, right) + FINE) break;
      let h =
        (0.55 * Math.sin(x * 0.0052 - t * 0.7 + y * 0.006) +
          0.35 * Math.sin(x * 0.0093 + t * 0.5 - y * 0.011 + 1) +
          0.18 * Math.sin(x * 0.017 - t * 0.9 + y * 0.019 + 2)) *
        amp;
      let ring = 0;
      for (const drop of motion.drops) {
        const age = (now - drop.t0) / 1000;
        const dx = x - drop.x * vw;
        const dy = (y - (vh - drop.y * vh)) * 2.4;
        const dist = Math.hypot(dx, dy);
        const front = age * 150;
        const e =
          Math.exp(-((dist - front) ** 2) / 5200) *
          Math.exp(-age * 0.55) *
          drop.amp;
        if (e < 0.004) continue;
        h += 1.4 * Math.cos((dist - front) * 0.045) * e;
        ring += e;
      }
      const light = smooth(-0.6, 1.1, h);
      const Y = y - h * 7 * env;
      const focus = Math.exp(
        -(((x - vw / 2) / fx) ** 2) - ((y - fcy) / fy) ** 2,
      );
      const a = Math.min(
        0.85,
        env *
          (0.04 + 0.32 * light * light + 0.4 * ring) *
          (0.12 + 1.5 * focus) *
          palette.water,
      );
      if (a < 0.006) continue;
      const r =
        (0.85 +
          env * (0.1 + (0.3 * light + 0.4 * ring) * (0.3 + 0.7 * focus))) *
        1.9;
      context.globalAlpha = a;
      sprite(
        context,
        palette,
        (x / vw) * 0.9 + t * 0.03,
        focus < 0.3 ? 'quiet' : light > 0.85 || ring > 0.25 ? 'bright' : 'tint',
        (x - left) * px,
        (Y - top) * px,
        r * px,
      );
    }
  }
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}
