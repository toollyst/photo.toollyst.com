import { rgbOfHex } from '../../core/color/color-space';

/*
 * Duotone's numbers and color, in floats: each color's luma, its contrast
 * changed round middle gray, picks a color between the shadows and
 * highlights colors. The GPU computes it for each pixel; its check
 * compares the GPU with it. Pure.
 */

export type DuotoneSettings = {
  shadows: string;
  highlights: string;
  contrast: number;
};

export function duotoneNumbers(props: DuotoneSettings) {
  const c = props.contrast * 2.55;
  return {
    contrast: (259 * (c + 255)) / (255 * (259 - c)),
    dark: rgbOfHex(props.shadows).map((v) => v / 255),
    light: rgbOfHex(props.highlights).map((v) => v / 255),
  };
}

/** One color (sRGB values, 0–1) as the duotone makes it. */
export function duotoneColor(
  [r, g, b]: readonly number[],
  { contrast, dark, light }: ReturnType<typeof duotoneNumbers>,
): [number, number, number] {
  const middle = 128 / 255;
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const t = Math.min(1, Math.max(0, contrast * (luma - middle) + middle));
  return [0, 1, 2].map((i) => dark[i] + (light[i] - dark[i]) * t) as [
    number,
    number,
    number,
  ];
}
