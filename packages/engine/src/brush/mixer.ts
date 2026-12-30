import type { Stroke } from '../core/types';
import type { Dab } from './dabs';
import { brushCover, dabReach } from './paint';

/*
 * Photoshop's Mixer Brush: paint that mixes with the wet paint already on
 * the canvas. The brush holds two paints: what it is loaded with (the
 * stroke's color; `load` says how long it lasts before the brush runs dry)
 * and what it picked up from the canvas (`wet` says how much). Each dab
 * reads the canvas under its tip (the layer's paint, over everything under
 * the layer with `sampleAll`), takes some of it onto the brush, and lays a
 * mix of the two (`mix`: canvas over loaded) straight onto the layer, so
 * the next dab reads it wet: a stroke drags and blends colors as it goes.
 * Lengths are in tips, so a preview mixes as the full size does. Pure.
 */

/** What a mixer brush carries from the canvas: its color (straight, 0–1) and how much (0–1). */
export type Pickup = { color: [number, number, number]; amount: number };

/**
 * Straight RGBA over a box of the picture, the layer's and under it:
 * bytes (0–255, the 8-bit engine's, rounded as each dab is laid) or
 * floats (0–1 and past, the GPU engine's, nothing rounded).
 */
export type MixTarget = {
  x: number;
  y: number;
  width: number;
  height: number;
  /** The picture's shorter side. */
  side: number;
  /** The layer's own pixels in the box: read and painted. */
  layer: Uint8ClampedArray | Float32Array;
  /** What is under the layer in the box, read with `sampleAll`; null to read the layer alone. */
  under: Uint8ClampedArray | Float32Array | null;
};

/** What a pixel's full value is: 255 in bytes, 1 in floats. */
const fullOf = (pixels: Uint8ClampedArray | Float32Array) =>
  pixels instanceof Float32Array ? 1 : 255;

/** Tips the brush travels while what it picked up is half replaced by the canvas. */
const HALF_LIFE = 1;
/** Tips the loaded paint lasts per load: 50 thins out over ten tips, 100 never runs out. */
const LOAD_REACH = 20;

/** How far a mixer brush has come: what it carries, how many tips it went and where it was. */
export type MixState = {
  pickup: Pickup | null;
  travelled: number;
  last: Pick<Dab, 'x' | 'y'> | null;
};

/** A mixer brush before its first dab, with `carried` on it or clean. */
export const mixFrom = (carried: Pickup | null = null): MixState => ({
  pickup: carried,
  travelled: 0,
  last: null,
});

/**
 * Lays `dabs` of `stroke` (from `strokeDabs`) with the mixer brush on
 * `target`, the brush starting with `carried` on it (a dirty brush) or
 * clean. What it carries away at the end.
 */
export function mixDabs(
  target: MixTarget,
  dabs: readonly Dab[],
  stroke: Stroke,
  carried: Pickup | null = null,
): Pickup | null {
  return mixOn(target, dabs, stroke, mixFrom(carried)).pickup;
}

/** `mixDabs` of the dabs that come after those that left the brush as `from` says; as it is after these. */
export function mixOn(
  target: MixTarget,
  dabs: readonly Dab[],
  stroke: Stroke,
  from: MixState,
): MixState {
  const brush = stroke.brush ?? {};
  const wet = (brush.wet ?? 50) / 100;
  const load = (brush.load ?? 50) / 100;
  // The canvas's share: none from a dry brush, whatever mix says.
  const mix = ((brush.mix ?? 50) / 100) * (wet > 0 ? 1 : 0);
  const life = load >= 1 ? Number.POSITIVE_INFINITY : 0.05 + LOAD_REACH * load;
  const { sampled, cover: coverOf } = brushCover(
    brush,
    stroke,
    (stroke.size / 100) * target.side,
  );
  const opacity = (brush.opacity ?? 100) / 100;
  const { layer, under, width } = target;
  const full = fullOf(layer);
  const fullUnder = under ? fullOf(under) : 1;
  // Bytes are rounded as they are written; floats are kept as they are.
  const put =
    full === 255 ? (v: number) => Math.round(v * 255) : (v: number) => v;
  let pickup = from.pickup && {
    color: [...from.pickup.color] as Pickup['color'],
    amount: from.pickup.amount,
  };
  let { travelled, last } = from;
  for (const dab of dabs) {
    // How far the brush moved since the last dab, in tips.
    const step = last
      ? Math.hypot(dab.x - last.x, dab.y - last.y) / dab.size
      : 0;
    travelled += step;
    last = dab;
    const r = dabReach(dab, sampled);
    const fromY = Math.max(target.y, Math.floor(dab.y - r));
    const toY = Math.min(target.y + target.height, Math.ceil(dab.y + r));
    const fromX = Math.max(target.x, Math.floor(dab.x - r));
    const toX = Math.min(target.x + width, Math.ceil(dab.x + r));
    if (toX <= fromX || toY <= fromY) continue;
    const cover = (x: number, y: number) =>
      coverOf(x + 0.5 - dab.x, y + 0.5 - dab.y, dab);
    const at = (x: number, y: number) =>
      ((y - target.y) * width + x - target.x) * 4;

    if (wet > 0) {
      // The canvas under the tip, weighted by the tip: premultiplied sums,
      // a sample every few pixels on a big tip.
      const every = Math.max(1, Math.floor(dab.size / 24));
      let weight = 0;
      let alpha = 0;
      const sum = [0, 0, 0];
      for (let y = fromY; y < toY; y += every) {
        for (let x = fromX; x < toX; x += every) {
          const c = cover(x, y);
          if (c <= 0) continue;
          const i = at(x, y);
          const al = layer[i + 3] / full;
          const au = under ? (under[i + 3] / fullUnder) * (1 - al) : 0;
          weight += c;
          alpha += c * (al + au);
          for (let k = 0; k < 3; k++) {
            sum[k] +=
              c *
              ((layer[i + k] / full) * al +
                (under ? (under[i + k] / fullUnder) * au : 0));
          }
        }
      }
      if (weight > 0) {
        const seen = alpha / weight;
        const color = sum.map((v) =>
          alpha > 0 ? v / alpha : 0,
        ) as Pickup['color'];
        // How much of what the brush carries the canvas replaces at this dab.
        const take = pickup ? (1 - 0.5 ** (step / HALF_LIFE)) * wet : 1;
        const before: Pickup = pickup ?? { color, amount: 0 };
        const amount = before.amount * (1 - take) + seen * take;
        pickup = {
          amount,
          color:
            amount > 0
              ? (before.color.map(
                  (v, k) =>
                    (v * before.amount * (1 - take) + color[k] * seen * take) /
                    amount,
                ) as Pickup['color'])
              : before.color,
        };
      }
    }

    // What the brush lays: loaded paint as long as it lasts, and picked-up paint.
    const loaded = Math.exp(-travelled / life) * (1 - mix);
    const picked = (pickup?.amount ?? 0) * mix;
    const paint = loaded + picked;
    if (paint <= 1e-4 || dab.alpha <= 0) continue;
    const color = dab.color.map(
      (v, k) => ((v / 255) * loaded + (pickup?.color[k] ?? 0) * picked) / paint,
    );
    const strength = Math.min(1, paint) * dab.alpha * opacity;
    for (let y = fromY; y < toY; y++) {
      for (let x = fromX; x < toX; x++) {
        const c = cover(x, y);
        if (c <= 0) continue;
        const a = c * strength;
        const i = at(x, y);
        const ab = layer[i + 3] / full;
        const out = a + ab * (1 - a);
        if (out <= 0) continue;
        for (let k = 0; k < 3; k++) {
          layer[i + k] = put(
            (color[k] * a + (layer[i + k] / full) * ab * (1 - a)) / out,
          );
        }
        layer[i + 3] = put(out);
      }
    }
  }
  return { pickup, travelled, last: last && { x: last.x, y: last.y } };
}
