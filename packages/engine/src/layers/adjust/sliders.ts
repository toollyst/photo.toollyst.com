/*
 * The Adjust layer's sliders as the numbers both engines work with: each
 * channel becomes `contrast · (v · gain + lift − 128) + 128 + shift` (in
 * levels of 255), then saturation and vibrance scale it from its luma.
 * Pure.
 */

export type AdjustSliders = {
  exposure: number;
  brightness: number;
  contrast: number;
  saturation: number;
  vibrance: number;
  temperature: number;
  tint: number;
};

/** Whether every slider is at 0. */
export const slidersMove = (props: AdjustSliders) =>
  [
    props.exposure,
    props.brightness,
    props.contrast,
    props.saturation,
    props.vibrance,
    props.temperature,
    props.tint,
  ].some((value) => value !== 0);

export function adjustNumbers(props: AdjustSliders) {
  const c = props.contrast * 2.55;
  const warm = props.temperature * 0.4;
  const magenta = props.tint * 0.4;
  return {
    gain: 2 ** (props.exposure / 50),
    /** Levels. */
    lift: props.brightness * 1.02,
    contrast: (259 * (c + 255)) / (255 * (259 - c)),
    /** Levels added to red, green and blue. */
    shift: [warm, -magenta, -warm] as const,
    saturation: 1 + props.saturation / 100,
    vibrance: props.vibrance / 100,
  };
}

/**
 * One color (sRGB values, 0–1, any number) through the sliders' numbers
 * (`adjustNumbers`), in floats, nothing clipped: what the GPU computes for
 * each pixel, and the exact result its check compares it with.
 */
export function slidColor(
  [r, g, b]: readonly number[],
  numbers: ReturnType<typeof adjustNumbers>,
): [number, number, number] {
  const middle = 128 / 255;
  const lift = numbers.lift / 255;
  const moved = [r, g, b].map(
    (v, i) =>
      numbers.contrast * (v * numbers.gain + lift - middle) +
      middle +
      numbers.shift[i] / 255,
  );
  if (numbers.saturation === 1 && numbers.vibrance === 0) {
    return moved as [number, number, number];
  }
  // Vibrance spares colors by how colorful they are already, none from a
  // spread of 1 on: past sRGB `1 − spread` would turn negative and flip
  // the colors (RT-137).
  const spread = Math.max(...moved) - Math.min(...moved);
  const spare = Math.max(0, 1 - spread);
  const factor = numbers.saturation * (1 + numbers.vibrance * spare);
  const luma = 0.2126 * moved[0] + 0.7152 * moved[1] + 0.0722 * moved[2];
  return moved.map((v) => luma + (v - luma) * factor) as [
    number,
    number,
    number,
  ];
}
