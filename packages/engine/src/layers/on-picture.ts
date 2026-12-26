import { type Heading, prop } from '../schema';

/*
 * Values that are a place on the picture or a direction on it, as many
 * layers have: written one way, so whatever moves the picture under them
 * (a crop, a turn, a mirror) moves them with it.
 */

type Values = Record<string, unknown>;

/**
 * How far across, or down, the picture a place is, in %. Past its edges
 * too, as a crop leaves one that was on what is cropped off; the slider
 * goes over the picture. `down`: the prop that says how far down, on the
 * one that says how far across.
 */
export const placeOn = (
  label: string,
  {
    down,
    ...given
  }: {
    down?: string;
    default?: number;
    hint?: string;
    visible?: (values: Values) => boolean;
  } = {},
) =>
  prop.number({
    label,
    default: 50,
    min: Number.NEGATIVE_INFINITY,
    max: Number.POSITIVE_INFINITY,
    sliderMin: 0,
    sliderMax: 100,
    unit: '%',
    slider: true,
    ...(down ? { across: { down } } : {}),
    ...given,
  });

/** Degrees counterclockwise from the right, as Photoshop's dials show them. */
export const DIAL: Heading = { zero: 'right', way: 'counterclockwise' };
/** Degrees clockwise from the right, as the canvas turns. */
export const TURNED: Heading = { zero: 'right', way: 'clockwise' };
/** Degrees clockwise from upright: a pattern, blades, an axis turned as a whole. */
export const UPRIGHT: Heading = { zero: 'up', way: 'clockwise' };
