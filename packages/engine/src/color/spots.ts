import { rgbOfHex } from '../core/color/color-space';

/*
 * Inks of their own (spot colors) in what is drawn: which colors stand for
 * one, and how much of it a pixel is. Pure.
 */

/** One ink, by the name the press knows it by. */
export type SpotInk = {
  name: string;
  /** The four inks (0–1) that stand for it where it isn't there. */
  cmyk: readonly [number, number, number, number];
  /** How it looks whole on paper, `#rrggbb`. */
  solid: string;
  /** The press's own black, laid over what is under it. */
  black?: true;
};

/** What a color of the picture stands for: which ink, how much of it (0–1), and whether what is under it stays (overprint). */
export type SpotMark = { ink: number; tint: number; over?: true };

export type SpotInks = {
  inks: readonly SpotInk[];
  /** By the color (`#rrggbb`) that stands for it where it is drawn. */
  marks: Readonly<Record<string, SpotMark>>;
  /** The steps that are nothing but inks laid over what is under them. */
  over?: readonly string[];
};

/**
 * How much of an ink each pixel has (0–255): what is darker in `gray`, the
 * picture with the ink as the gray of its tint, than in `white`, the same
 * with it white (RGBA both). Whatever is over it, fades it or cuts it is in
 * both, so only the ink is left.
 */
export function inkAmounts(
  white: Uint8ClampedArray,
  gray: Uint8ClampedArray,
): Uint8Array {
  const amounts = new Uint8Array(white.length >> 2);
  for (let p = 0; p < amounts.length; p++) {
    const i = p * 4;
    const apart =
      (white[i] + white[i + 1] + white[i + 2]) * white[i + 3] -
      (gray[i] + gray[i + 1] + gray[i + 2]) * gray[i + 3];
    amounts[p] = Math.min(255, Math.max(0, apart / 765 + 0.5));
  }
  return amounts;
}

const grayOf = (tint: number) => {
  const level = Math.round(255 * (1 - tint))
    .toString(16)
    .padStart(2, '0');
  return `#${level}${level}${level}`;
};

/** What each marked color is drawn as: white, or the gray of its tint for one ink. */
export function inkColors(
  { marks }: SpotInks,
  ink: number | null,
): Map<string, string> {
  return new Map(
    Object.entries(marks).map(([color, mark]) => [
      color,
      mark.ink === ink ? grayOf(mark.tint) : '#ffffff',
    ]),
  );
}

/** Lays inks over RGBA pixels as they look on paper, in place: each darkens what is there by as much of it as there is. */
export function layInks(
  pixels: Uint8ClampedArray,
  inks: readonly { solid: string; amounts: Uint8Array }[],
) {
  for (const { solid, amounts } of inks) {
    const taken = rgbOfHex(solid).map((v) => 1 - v / 255);
    for (let p = 0; p < amounts.length; p++) {
      if (!amounts[p]) continue;
      const part = amounts[p] / 255;
      for (let c = 0; c < 3; c++) pixels[p * 4 + c] *= 1 - part * taken[c];
    }
  }
}

/** One plate alone, as its film is: RGBA pixels in the gray of how much there is. */
export function plateAlone(amounts: Uint8Array): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(amounts.length * 4);
  for (let p = 0; p < amounts.length; p++) {
    pixels.fill(255 - amounts[p], p * 4, p * 4 + 3);
    pixels[p * 4 + 3] = 255;
  }
  return pixels;
}

/** How bright a color (0–255) is to the eye. */
const brightness = (r: number, g: number, b: number) =>
  0.299 * r + 0.587 * g + 0.114 * b;

/** From this bright on, nothing is printed: paper. */
const PAPER = 250;

/** The places within `radius` of one, the nearest first. */
function discOf(radius: number): [x: number, y: number][] {
  const reach = Math.ceil(radius);
  const places: [x: number, y: number][] = [];
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      if (Math.hypot(x, y) <= Math.max(1, radius)) places.push([x, y]);
    }
  }
  return places.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
}

/**
 * Lets inks of their own and the picture round them go `radius` pixels
 * into each other, in place, so no paper shows where the plates are a
 * little off: the lighter of the two goes into the darker, where it isn't
 * seen. `pixels` (RGBA, `width` wide) is the picture without the inks.
 */
export function trapInks(
  { pixels, width }: { pixels: Uint8ClampedArray; width: number },
  inks: readonly { solid: string; amounts: Uint8Array }[],
  radius: number,
) {
  if (radius <= 0) return;
  const count = pixels.length >> 2;
  const disc = discOf(radius);
  const was = pixels.slice();
  const lightAt = (p: number) =>
    was[p * 4 + 3]
      ? brightness(was[p * 4], was[p * 4 + 1], was[p * 4 + 2])
      : 255;
  /** The places next to one, those of its row and column. */
  const beside = (p: number) => {
    const x = p % width;
    return [
      x > 0 ? p - 1 : -1,
      x < width - 1 ? p + 1 : -1,
      p - width,
      p + width < count ? p + width : -1,
    ].filter((q) => q >= 0);
  };
  const near = (p: number, each: (q: number) => void) => {
    const x = p % width;
    for (const [dx, dy] of disc) {
      const q = p + dy * width + dx;
      if (x + dx >= 0 && x + dx < width && q >= 0 && q < count) each(q);
    }
  };
  for (const { solid, amounts } of inks) {
    const [r, g, b] = rgbOfHex(solid);
    const light = brightness(r, g, b);
    const had = amounts.slice();
    for (let p = 0; p < count; p++) {
      if (!had[p]) continue;
      const round = beside(p);
      const out = round.find((q) => !had[q] && lightAt(q) < PAPER);
      // Laid over the picture, it has no edge for paper to show at.
      const isCut = [p, ...round].some((q) => had[q] && lightAt(q) >= PAPER);
      if (out === undefined || !isCut) continue;
      // An edge's own pixel has part of it: as much as just inside.
      const most = Math.max(had[p], ...round.map((q) => had[q]));
      if (255 - ((255 - light) * most) / 255 >= lightAt(out)) {
        near(p, (q) => {
          const isOut = q === p || (!had[q] && lightAt(q) < PAPER);
          if (isOut && amounts[q] < most) amounts[q] = most;
        });
        continue;
      }
      near(out, (q) => {
        if (!had[q]) return;
        for (let c = 0; c < 3; c++) {
          const color = was[out * 4 + c];
          if (pixels[q * 4 + c] > color) pixels[q * 4 + c] = color;
        }
        pixels[q * 4 + 3] = Math.max(pixels[q * 4 + 3], was[out * 4 + 3]);
      });
    }
  }
}
