import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type AnyTool,
  defaultValues,
  FORMAT_OPTIONS,
  type FormValues,
  fieldSpec,
  fillText,
  isBound,
  type Knobs,
  layerKindOf,
  type PropSpec,
  type Translate,
} from '@photo/engine';
import {
  EDIT_FEATURES,
  FEATURE_GROUPS,
  getTool,
  LOOK_CATEGORIES,
  layerMenu,
  layerPresets,
  presets,
  textPresets,
  tools,
} from '@photo/engine-tools';
import { ko } from '@photo/locale-ko';
import { describe, expect, it } from 'vitest';

import { srcOf } from './sources';

const SOURCES = srcOf('engine-tools');

/** Names that read the same in Korean: file formats, paper sizes, channels. */
const SAME = new Set([
  ...FORMAT_OPTIONS.map((option) => option.label),
  'JPG',
  'PDF',
  'RGB',
  'LUT',
  'A4',
  'A5',
]);

/** A text with words in it, which Korean has to say. */
const needsKorean = (text: string) => /[A-Za-z]/.test(text) && !SAME.has(text);

/** The texts of `said` that have no Korean, as `where: text` lines. */
const missing = (said: readonly Said[]) => [
  ...new Set(
    said
      .filter(({ text }) => needsKorean(text) && !(text in ko))
      .map(({ where, text }) => `${where}: ${text}`),
  ),
];

type Said = { where: string; text: string };

const saidBy = (where: string, texts: readonly (string | undefined)[]) =>
  texts.flatMap((text) => (text ? [{ where, text }] : []));

/** A control's label, hint and option labels. */
const specTexts = (spec: {
  label?: string;
  hint?: string;
  options?: readonly { label: string }[];
}) => [
  spec.label,
  spec.hint,
  ...(spec.options ?? []).map((option) => option.label),
];

const knobTexts = (knobs: Knobs = {}) =>
  Object.values(knobs).flatMap((knob) => [knob.label, ...(knob.ends ?? [])]);

/** Everything a tool's form says that the tool wrote itself. */
function toolTexts(tool: AnyTool): Said[] {
  const where = `tool ${tool.id}`;
  return [
    ...saidBy(where, [tool.name, tool.description]),
    ...Object.entries(tool.fields).flatMap(([key, field]) =>
      saidBy(
        `${where}, field ${key}`,
        // A bound field says only what it overrides; a computed one brings
        // its whole control.
        specTexts(isBound(field) ? field : (field.prop as PropSpec)),
      ),
    ),
    ...saidBy(
      `${where}, knobs`,
      knobTexts(tool.knobs as Record<string, Knobs[string]>),
    ),
    ...(tool.companions?.() ?? []).flatMap((step) =>
      saidBy(`${where}, companion ${step.toolId}`, knobTexts(step.knobs)),
    ),
  ];
}

/**
 * Manual layers a person can get: from the Add layer menu, a recipe, a
 * ready-made layer, a tool's companions, and the brush's Paint layer.
 */
const manualLayers: AnyTool[] = [
  ...new Set([
    'layer:paint',
    ...layerMenu.flatMap((group) => group.items.map((item) => item.toolId)),
    ...layerPresets.flatMap((preset) =>
      preset.items.map((item) => item.toolId),
    ),
    ...presets.flatMap((preset) => preset.steps.map((step) => step.toolId)),
    ...tools.flatMap((tool) =>
      (tool.companions?.() ?? []).map((step) => step.toolId),
    ),
  ]),
]
  .filter((id) => layerKindOf(id))
  .flatMap((id) => getTool(id) ?? []);

// The same expression as complete.test.ts: `t('…')`, `translate('…')`,
// `msg('…')`, and a template with nothing put in.
const SAID =
  /(?<![\w.])(?:t|translate|msg)\(\s*(['"`])((?:\\[\s\S]|(?!\1)[^\\])*)\1/g;

const sourcesOf = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcesOf(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

const literals: Said[] = sourcesOf(SOURCES).flatMap((file) =>
  [...readFileSync(file, 'utf8').matchAll(SAID)].map((match) => ({
    where: file.slice(SOURCES.length + 1),
    text: match[2].replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n'),
  })),
);

/** Values worth trying in a control, so a summary says all it can say. */
function valuesFor(spec: PropSpec): unknown[] {
  switch (spec.type) {
    case 'number':
      return [spec.min, spec.max];
    case 'select':
      return spec.options.map((option) => option.value);
    case 'boolean':
      return [true, false];
    case 'color':
      return ['transparent', '#123456'];
    case 'text':
      return ['', 'Hello'];
    case 'photos':
      return [[], ['a'], ['a', 'b']];
    case 'lut':
      return [{ name: 'Mine', data: 'AAAA' }];
    case 'curve':
      return [
        {
          rgb: [0, 0.1, 1, 1],
          red: [0, 0.1, 1, 1],
          green: [0, 0.1, 1, 1],
          blue: [0, 0.1, 1, 1],
        },
      ];
    case 'strokes':
      return [[], [{}], [{}, {}]];
    default:
      return [];
  }
}

/**
 * A tool's form filled in many ways: its defaults, every control at each of
 * its values (alone, and with every slider at an end), and each change
 * alone with a long line of others before it.
 */
function forms(tool: AnyTool): FormValues[] {
  const base = defaultValues(tool);
  const specs = Object.keys(tool.fields).map(
    (key) => [key, fieldSpec(tool, key)] as const,
  );
  const sliders = (end: 'min' | 'max') =>
    Object.fromEntries(
      specs.flatMap(([key, spec]) =>
        spec.type === 'number' ? [[key, spec[end]]] : [],
      ),
    );
  const starts = [base, { ...base, ...sliders('min') }];
  starts.push({ ...base, ...sliders('max') });
  return [
    ...starts,
    ...specs.flatMap(([key, spec]) =>
      valuesFor(spec).flatMap((value) =>
        starts.map((start) => ({ ...start, [key]: value })),
      ),
    ),
  ];
}

/** Every text `summarize` asks the translator for, over the tool's forms. */
function asked(tool: AnyTool, values = forms(tool)): Said[] {
  const texts = new Set<string>();
  const t: Translate = (text, vars) => {
    texts.add(text);
    return fillText(text, vars);
  };
  for (const form of values) tool.summarize(form, t);
  return saidBy(`summary of ${tool.id}`, [...texts]);
}

/** The forms the recipes fill in for a tool. */
const recipeForms = (tool: AnyTool): FormValues[] =>
  presets.flatMap((preset) =>
    preset.steps
      .filter((step) => step.toolId === tool.id)
      .map((step) => ({ ...defaultValues(tool), ...step.values })),
  );

describe('the Korean of the tool catalog', () => {
  it('names and describes every tool, with its fields and inputs', () => {
    expect(missing(tools.flatMap(toolTexts))).toEqual([]);
  });

  it('names every manual layer and the Add layer menu', () => {
    expect(
      missing([
        ...manualLayers.flatMap((tool) =>
          saidBy(`manual layer ${tool.id}`, [tool.name]),
        ),
        ...layerMenu.flatMap((group) => [
          ...saidBy('Add layer menu, heading', [group.label]),
          ...group.items.flatMap((item) =>
            saidBy(`Add layer menu, ${group.label}`, [item.label, item.name]),
          ),
        ]),
      ]),
    ).toEqual([]);
  });

  it('names and describes every feature that is not a tool, and every group', () => {
    expect(
      missing([
        ...EDIT_FEATURES.flatMap((each) =>
          saidBy(`feature ${each.id}`, [each.name, each.description]),
        ),
        ...FEATURE_GROUPS.flatMap((group) =>
          saidBy(`feature group ${group.id}`, [group.label]),
        ),
      ]),
    ).toEqual([]);
  });

  it('names every text to add and every category of looks', () => {
    expect(
      missing([
        ...textPresets.flatMap((preset) =>
          saidBy(`text preset ${preset.id}`, [preset.name]),
        ),
        ...LOOK_CATEGORIES.flatMap((category) =>
          saidBy(`look category ${category.id}`, [category.label]),
        ),
      ]),
    ).toEqual([]);
  });

  it('names and describes every ready-made layer', () => {
    expect(
      missing(
        layerPresets.flatMap((preset) =>
          saidBy(`ready-made layer ${preset.id}`, [
            preset.name,
            preset.description,
          ]),
        ),
      ),
    ).toEqual([]);
  });

  it('names and describes every recipe, with its pinned settings', () => {
    expect(
      missing(
        presets.flatMap((preset) => [
          ...saidBy(`recipe ${preset.id}`, [preset.name, preset.description]),
          ...preset.steps.flatMap((step) =>
            saidBy(
              `recipe ${preset.id}, ${step.toolId}`,
              // A step on a ready-made layer carries that layer's name.
              [step.board, ...knobTexts(step.knobs)],
            ),
          ),
        ]),
      ),
    ).toEqual([]);
  });

  it('says every text the catalog says through t', () => {
    expect(literals.length).toBeGreaterThan(0);
    expect(
      missing(literals.filter(({ text }) => !text.includes('${'))),
    ).toEqual([]);
  });

  it('finds no text of the catalog built from parts', () => {
    // `t(`${count} photos`)` has no key: write t('{count} photos', { count }).
    const built = literals
      .filter(({ text }) => text.includes('${'))
      .map(({ where, text }) => `${where}: ${text}`);
    expect(built).toEqual([]);
  });

  it('says every summary of every tool at its defaults', () => {
    expect(
      missing(tools.flatMap((tool) => asked(tool, [defaultValues(tool)]))),
    ).toEqual([]);
  });

  it('says every summary of every tool, however its form is filled', () => {
    // Catches keys handed to `t` in a variable: `t(LABELS[key])`.
    expect(
      missing(
        tools.flatMap((tool) => [
          ...asked(tool),
          ...asked(tool, recipeForms(tool)),
        ]),
      ),
    ).toEqual([]);
  });

  it('says every summary of every manual layer', () => {
    // A manual layer lists its changed settings by their labels and options,
    // which the engine's Korean (engine.ts) says.
    expect(
      missing(
        manualLayers.flatMap((tool) => [
          ...asked(tool),
          ...asked(tool, recipeForms(tool)),
        ]),
      ),
    ).toEqual([]);
  });

  it('keeps a summary in English as it was written', () => {
    // English is the text itself: nothing is lost on the way through `t`.
    const resize = getTool('resize-image');
    const english: Translate = (text, vars) => fillText(text, vars);
    expect(
      resize?.summarize(
        { ...defaultValues(resize), mode: 'width', width: 1200 },
        english,
      ),
    ).toBe('1200 px wide');
  });
});
