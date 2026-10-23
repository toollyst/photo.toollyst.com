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
