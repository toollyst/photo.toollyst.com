import { byteOfLinear, LINEAR_OF_BYTE } from '../core/color/color-space';
import type { PartOf } from '../core/types';

/*
 * Lightroom's post-crop vignette, past its Paint Overlay (the layer draws
 * that one as a gradient of black or white). The same ring decides how
 * strongly each pixel is reached; what reaching it does is the style.
 * Highlight priority moves each channel by stops in linear light, so a
 * blown sky in a darkened corner gets its tone back, and a lightened one
 * clips channel by channel (bright colors run to white). Color priority
 * scales the pixel's three channels together, lightening only as far as
 * its brightest channel can go, so colors keep their hue and saturation.
 * Highlights keeps bright spots bright where it darkens. Pure, on RGBA
 * bytes in place.
 */

export type VignetteStyle = 'paint' | 'highlight' | 'color';

export type Vignette = {
  /** −100–100: above 0 darkens the edges, below lightens them. */
  amount: number;
  /** 0–100 %: how much of the middle stays untouched. */
  size: number;
  /** 0–100 %: how gradually it comes in. */
  softness: number;
  /** 0–100 %: 0 follows the photo's shape, 100 is a circle. */
  roundness: number;
  /** 0–100: bright pixels kept from darkening. */
  highlights: number;
};

/** The stops a full vignette moves the corners by. */
const STOPS = 3;

/**
 * The ring: in a space where the ellipse through the edge midpoints (or a
 * circle, at full roundness) has radius 1, where the vignette starts and
 * where it is full.
 */
export function vignetteRing(
  width: number,
  height: number,
  {
    size,
    softness,
    roundness,
  }: Pick<Vignette, 'size' | 'softness' | 'roundness'>,
) {
  const round = roundness / 100;
  const half = Math.hypot(width, height) / 2;
  const sx = (1 - round) * (width / 2) + round * half;
  const sy = (1 - round) * (height / 2) + round * half;
  const corner = Math.hypot(width / 2 / sx, height / 2 / sy);
  const start = corner * (size / 100);
  const end = Math.max(
    start + 0.001,
    start + (corner - start) * (softness / 100),
  );
  return { sx, sy, corner, start, end };
}

/**
 * `data` vignetted in the `highlight` or `color` style. `part`: where in
 * the whole picture it lies when it is a part of one.
 */
export function vignettePixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  style: Exclude<VignetteStyle, 'paint'>,
  settings: Vignette,
  { x: left, y: top, whole }: PartOf = {
    x: 0,
    y: 0,
    whole: { width, height },
  },
): void {
  if (settings.amount === 0) return;
  const { sx, sy, start, end } = vignetteRing(
    whole.width,
    whole.height,
    settings,
  );
  const strength = Math.abs(settings.amount) / 100;
  const darken = settings.amount > 0;
  const keep = darken ? settings.highlights / 100 : 0;
  const cx = whole.width / 2 - left;
  const cy = whole.height / 2 - top;
  for (let y = 0; y < height; y++) {
    const dy = (y + 0.5 - cy) / sy;
    for (let x = 0; x < width; x++) {
      const dx = (x + 0.5 - cx) / sx;
      const reach = Math.min(
        1,
        Math.max(0, (Math.hypot(dx, dy) - start) / (end - start)),
      );
      if (reach === 0) continue;
      const i = (y * width + x) * 4;
      const r = LINEAR_OF_BYTE[data[i]];
      const g = LINEAR_OF_BYTE[data[i + 1]];
      const b = LINEAR_OF_BYTE[data[i + 2]];
      let weight = reach * strength;
      if (keep > 0) {
        // Smoothstep of the brightness from mid-gray up to white.
        const light = Math.min(
          1,
          Math.max(0, (0.2126 * r + 0.7152 * g + 0.0722 * b - 0.18) / 0.82),
        );
        weight *= 1 - keep * light * light * (3 - 2 * light);
      }
      let factor = 2 ** ((darken ? -STOPS : STOPS) * weight);
      if (style === 'color' && !darken) {
        const most = Math.max(r, g, b);
        if (most > 0) factor = Math.min(factor, Math.max(1, 1 / most));
      }
      data[i] = byteOfLinear(r * factor);
      data[i + 1] = byteOfLinear(g * factor);
      data[i + 2] = byteOfLinear(b * factor);
    }
  }
}
