import type { ComponentType } from 'react';

import type { Translate } from '../core/translate';
import type { Option, PropSpec } from '../schema';

/*
 * A step's form: "set up these layers, and let people fill in these
 * fields". It holds no pixel code. The engine turns the form into layers and
 * renders them. Each engine layer is one (`layerTool`): its fields are the
 * layer's props.
 */

export type FormValues = Record<string, unknown>;

/** A layer the tool sets up. Props left out take the layer's defaults. */
export type LayerTemplate = {
  id: string;
  kind: string;
  props?: Record<string, unknown>;
};

/**
 * A field that edits one layer prop. The control comes from the prop's spec;
 * anything set here overrides it for this tool.
 */
export type BoundField = {
  /** `<layerId>.<prop>` */
  bind: string;
  label?: string;
  hint?: string;
  /** Narrows or relabels a select's options. */
  options?: readonly Option[];
  min?: number;
  max?: number;
  step?: number;
  visible?: (values: FormValues) => boolean;
};

/**
 * A field with its own control that sets one or more props, e.g. a preset
 * picker. Computed fields apply after bound ones, so they can override them.
 */
export type ComputedField = {
  prop: PropSpec;
  apply: (
    value: unknown,
    set: (path: string, value: unknown) => void,
    values: FormValues,
  ) => void;
  visible?: (values: FormValues) => boolean;
};

export type ToolField = BoundField | ComputedField;

export type ToolDefinition<
  F extends Record<string, ToolField> = Record<string, ToolField>,
> = {
  id: string;
  name: string;
  /** One or two sentences, shown in help tips. */
  description: string;
  icon: ComponentType<{ className?: string }>;
  layers: LayerTemplate[];
  /** In form order. */
  fields: F;
  /**
   * Short text shown under the step name, e.g. "50% → 1200×800". Words go
   * through `t`, so the line reads in the reader's language.
   */
  summarize(values: { [K in keyof F]: unknown }, t: Translate): string;
};

export type AnyTool = ToolDefinition;

export const defineTool = <const F extends Record<string, ToolField>>(
  tool: ToolDefinition<F>,
): AnyTool => tool as unknown as AnyTool;

/** What a step stores: the tool's form, plus prop edits made outside the form. */
export type ToolRequest = {
  toolId: string;
  values: FormValues;
  /** `<layerId>.<prop>` → value, for props no field binds (handles). */
  overrides?: Record<string, unknown>;
};

/**
 * A field a short form shows. `label` is what people see ("Warmth" for
 * Temperature); `ends` names the two ends of a slider ("Cooler", "Warmer").
 */
export type Knob = { label?: string; ends?: readonly [string, string] };

/** The fields a short form shows, by field key. */
export type Knobs = Record<string, Knob>;
