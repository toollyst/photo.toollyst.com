import type { ShadowPart } from '../../core/area/subject';
import { createCanvas } from '../../render/canvas';

/*
 * Worker only. How the cutout shapes its mask's edge and draws the shadow
 * the subject stands on, the same for both engines: the numbers here, the
 * shadow's shape drawn by the canvas (its coverage), blurred and laid by
 * each engine its own way.
 */

/** Pushes the mask's soft edge toward a clean cut as `edge` goes from 0 to 100. */
export function edgeCurve(edge: number): (alpha: number) => number {
  const { low, high } = edgeSpan(edge);
  return (alpha) => {
    const t = Math.min(1, Math.max(0, (alpha - low) / (high - low)));
    return t * t * (3 - 2 * t);
  };
}

/** Where `edgeCurve` starts and ends: the soft edge kept between them. */
export function edgeSpan(edge: number) {
  const half = Math.max(0.02, 0.5 * (1 - edge / 100));
  return { low: 0.5 - half, high: 0.5 + half };
}

/** Below this spread of the photo's gray (squared, 0–1) a box is flat, and the mask is smoothed there. */
export const REFINE_EPS = 1e-4;

/** The guided filter's box round each pixel for `refine` % of the shorter side. */
export const refineRadius = (width: number, height: number, refine: number) =>
  Math.max(1, Math.round((Math.min(width, height) * refine) / 100));

/** The blur of the background, for `blur` % of the shorter side (`blurCanvas`'s radius). */
export const backgroundBlur = (width: number, height: number, blur: number) =>
  (Math.min(width, height) * blur) / 100;

/**
 * A shadow part's ellipse drawn on a canvas of its own, room round it for
 * its blur, and where its corner goes on the picture: whole pixels, the
 * ellipse at its own place inside (the GPU engine and its exact reference
 * lay it as it is, never shifted between pixels).
 */
export function shadowCoverage(part: ShadowPart) {
  const pad = Math.ceil(part.blur * 3) + 1;
  const x = Math.floor(part.cx - part.rx - pad);
  const y = Math.floor(part.cy - part.ry - pad);
  const [canvas, context] = createCanvas(
    Math.max(1, Math.ceil(part.cx + part.rx + pad) - x),
    Math.max(1, Math.ceil(part.cy + part.ry + pad) - y),
  );
  context.beginPath();
  context.ellipse(
    part.cx - x,
    part.cy - y,
    part.rx,
    part.ry,
    0,
    0,
    2 * Math.PI,
  );
  context.fill();
  return { canvas, x, y };
}
