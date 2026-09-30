import { clamp, clampPlacement, clampRect, FULL_RECT } from '../core/geometry';
import type { Placement, Rect } from '../core/types';

/*
 * Every setting in the engine is described by a prop spec. The same spec
 * drives the value checks here, the controls in the full inspector and the
 * fields a tool exposes, so a setting is defined once.
 */

export type Option<V extends string | number = string | number> = {
  value: V;
  label: string;
};

type Base<T> = {
  label: string;
  /** One sentence, shown as help next to the control. */
  hint?: string;
  default: T;
  /** Hides the control unless this returns true for the sibling values. */
  visible?: (values: Record<string, unknown>) => boolean;
};

export type NumberProp = Base<number> & {
  type: 'number';
  min: number;
  max: number;
  step?: number;
  unit?: string;
  /** Pairs the number input with a slider. */
  slider?: boolean;
};

export type BooleanProp = Base<boolean> & { type: 'boolean' };

export type SelectProp<V extends string | number = string | number> =
  Base<V> & {
    type: 'select';
    options: readonly Option<V>[];
    /** Also accepts values outside the options, of the same type as the default. */
    custom?: boolean;
  };

export type ColorProp = Base<string> & {
  type: 'color';
  /** Also allows `transparent`. */
  alpha?: boolean;
};

export type RectProp = Base<Rect> & { type: 'rect' };

/** Where an overlay sits and how it is turned. Dragged on the canvas. */
export type TransformProp = Base<Placement> & { type: 'transform' };

/** Other photos in the workspace, by id, in order. */
export type PhotosProp = Base<string[]> & {
  type: 'photos';
  max: number;
  /**
   * The photo being edited is slot 1 and these follow (collage, PDF). Off for
   * layers that only read other photos, like a placed logo.
   */
  selfFirst?: boolean;
};

export type TextProp = Base<string> & {
  type: 'text';
  multiline?: boolean;
  maxLength?: number;
  placeholder?: string;
};

export type PropSpec =
  | NumberProp
  | BooleanProp
  | SelectProp
  | ColorProp
  | RectProp
  | TransformProp
  | TextProp
  | PhotosProp;

export type PropSchema = Record<string, PropSpec>;

export type ValueOf<P extends PropSpec> = P extends NumberProp
  ? number
  : P extends BooleanProp
    ? boolean
    : P extends SelectProp<infer V>
      ? V
      : P extends ColorProp
        ? string
        : P extends RectProp
          ? Rect
          : P extends TransformProp
            ? Placement
            : P extends TextProp
              ? string
              : P extends PhotosProp
                ? string[]
                : never;

export type PropsOf<S extends PropSchema> = { [K in keyof S]: ValueOf<S[K]> };

export const prop = {
  number: (spec: Omit<NumberProp, 'type'>): NumberProp => ({
    type: 'number',
    ...spec,
  }),
  boolean: (spec: Omit<BooleanProp, 'type'>): BooleanProp => ({
    type: 'boolean',
    ...spec,
  }),
  select: <const V extends string | number>(
    spec: Omit<SelectProp<V>, 'type'>,
  ): SelectProp<V> => ({ type: 'select', ...spec }),
  color: (spec: Omit<ColorProp, 'type'>): ColorProp => ({
    type: 'color',
    ...spec,
  }),
  rect: (
    spec: Omit<RectProp, 'type'> = { label: 'Area', default: FULL_RECT },
  ) => ({ type: 'rect', ...spec }) satisfies RectProp,
  transform: (spec: Omit<TransformProp, 'type'>): TransformProp => ({
    type: 'transform',
    ...spec,
  }),
  text: (spec: Omit<TextProp, 'type'>): TextProp => ({ type: 'text', ...spec }),
  photos: (spec: Omit<PhotosProp, 'type'>): PhotosProp => ({
    type: 'photos',
    ...spec,
  }),
};

const HEX = /^#[0-9a-f]{6}$/i;

const isRect = (value: unknown): value is Rect =>
  typeof value === 'object' &&
  value !== null &&
  ['x', 'y', 'width', 'height'].every(
    (key) => typeof (value as Record<string, unknown>)[key] === 'number',
  );

/** Coerces a stored or user value into a valid one, falling back to the default. */
export function normalizeValue(spec: PropSpec, value: unknown): unknown {
  switch (spec.type) {
    case 'number': {
      const n = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(n) ? clamp(n, spec.min, spec.max) : spec.default;
    }
    case 'boolean':
      return typeof value === 'boolean' ? value : spec.default;
    case 'select':
      return spec.options.some((option) => option.value === value) ||
        (spec.custom && typeof value === typeof spec.default)
        ? value
        : spec.default;
    case 'color':
      return typeof value === 'string' &&
        (HEX.test(value) || (spec.alpha && value === 'transparent'))
        ? value
        : spec.default;
    case 'rect':
      return isRect(value) ? clampRect(value) : spec.default;
    case 'transform':
      return isRect(value) && typeof (value as Placement).rotation === 'number'
        ? clampPlacement(value as Placement)
        : spec.default;
    case 'photos':
      return Array.isArray(value)
        ? value.filter((id) => typeof id === 'string').slice(0, spec.max)
        : spec.default;
    case 'text':
      return typeof value === 'string'
        ? value.slice(0, spec.maxLength ?? 500)
        : spec.default;
  }
}

export function normalizeProps<S extends PropSchema>(
  schema: S,
  values: Record<string, unknown>,
): PropsOf<S> {
  const props: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(schema)) {
    props[key] = normalizeValue(spec, values[key]);
  }
  return props as PropsOf<S>;
}

export const defaultsOf = <S extends PropSchema>(schema: S): PropsOf<S> =>
  normalizeProps(schema, {});
