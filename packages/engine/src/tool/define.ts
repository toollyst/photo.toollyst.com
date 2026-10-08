import type { ComponentType } from 'react';

import type { Translate } from '../core/translate';
import type { Option, PropSpec } from '../schema';

/*
 * A tool is a request form (신청서) handed to the canvas: "set up these layers,
 * and let the user fill in these fields". It holds no pixel code. The engine
 * turns the form into layers and renders them.
 */

export type ToolCategory =
  | 'edit'
  | 'adjust'
  | 'effects'
  | 'text'
  | 'combine'
  | 'convert'
  | 'info';

export const TOOL_CATEGORIES: { id: ToolCategory; label: string }[] = [
  { id: 'edit', label: 'Edit' },
  { id: 'adjust', label: 'Adjust' },
  { id: 'effects', label: 'Effects' },
  { id: 'text', label: 'Text' },
  { id: 'combine', label: 'Combine & split' },
  { id: 'convert', label: 'Convert' },
  { id: 'info', label: 'Info' },
];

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
  /** Route segment for the tool page: /tools/<slug>. */
  slug: string;
  name: string;
  /** One or two sentences, shown in help tips and on the tool page. */
  description: string;
  category: ToolCategory;
  icon: ComponentType<{ className?: string }>;
  /** Extra search terms for the tool list and command palette. */
  keywords?: string[];
  layers: LayerTemplate[];
  /** In form order. */
  fields: F;
  /**
   * The tool's inputs: the few fields Quick shows when the tool is put on by
   * itself, from its tool page. A place on the photo (a frame, a box) is
   * dragged there. Left out, every field is an input. Pro shows every field.
   */
  knobs?: { [K in keyof F]?: Knob };
  /**
   * Short text shown under the step name, e.g. "50% → 1200×800". Words go
   * through `t`, so the line reads in the reader's language.
   */
  summarize(values: { [K in keyof F]: unknown }, t: Translate): string;
  /** Only listed in lab mode (engine layers exposed as raw tools). */
  lab?: boolean;
  /**
   * `false` keeps a tool out of the workspace tool list and command palette.
   * For variants that exist for their own search page (e.g. png-to-jpg); they
   * still get a tool page.
   */
  listed?: boolean;
  /**
   * Layers added with the tool as steps of their own, after its step and in
   * one group with it, e.g. a date stamp as a text layer. People then see
   * them, pick them on the canvas and change their place, font and color.
   * A function, so values like today's date are fresh each time.
   */
  companions?: () => PresetStep[];
};

export type AnyTool = ToolDefinition;

export const defineTool = <const F extends Record<string, ToolField>>(
  tool: ToolDefinition<F>,
): AnyTool => tool as unknown as AnyTool;

/** What a step stores: the tool's form, plus prop edits made outside the form. */
export type ToolRequest = {
  toolId: string;
  values: FormValues;
  /** `<layerId>.<prop>` → value, for props no field binds (lab edits, handles). */
  overrides?: Record<string, unknown>;
};

/**
 * A field pinned for Quick view, where a recipe shows only these. `label` is
 * what beginners see ("Warmth" for Temperature); `ends` names the two ends of
 * a slider ("Cooler", "Warmer").
 */
export type Knob = { label?: string; ends?: readonly [string, string] };

/** Pinned fields of a step, by field key. */
export type Knobs = Record<string, Knob>;

/** One step of a preset: a tool, the form values to start it with and its pins. */
export type PresetStep = {
  toolId: string;
  values?: FormValues;
  knobs?: Knobs;
  /**
   * The layer (board) it is on, by name: steps sharing a name go on one
   * layer, whose own `layer:board` step names it too.
   */
  board?: string;
};

/**
 * A preset is a ready-made list of steps, applied to a photo in one go and
 * undone in one go. Steps stay separate, so each can still be tweaked.
 */
export type PresetDefinition = {
  id: string;
  name: string;
  /** One sentence: what the photo looks like after. */
  description: string;
  icon: ComponentType<{ className?: string }>;
  steps: PresetStep[];
  /**
   * Where a look is listed besides All, by category id (the catalog's
   * `LOOK_CATEGORIES`, e.g. `portrait`, `film`, `food`).
   */
  categories?: readonly string[];
};

export const definePreset = (preset: PresetDefinition): PresetDefinition =>
  preset;
