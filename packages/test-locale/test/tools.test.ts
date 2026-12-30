import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FEATURE_GROUPS, FEATURES } from '@photo/doc';
import {
  type AnyTool,
  defaultValues,
  FORMAT_OPTIONS,
  type FormValues,
  fieldSpec,
  fillText,
  type PropSpec,
  type Translate,
} from '@photo/engine';
import {
  BRUSH_GROUPS,
  getTool,
  layerMenu,
  layerTools,
  layerVariants,
  OUR_BRUSHES,
  textPresets,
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
      return [{ name: 'Mine', asset: 'lut-mine' }];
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

describe('the Korean of the layers people add', () => {
  it('names every layer and the Add layer menu', () => {
    expect(
      missing([
        ...layerTools.flatMap((tool) =>
          saidBy(`layer ${tool.id}`, [tool.name]),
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

  it('names everything one layer does, no two alike', () => {
    const variants = layerTools.flatMap((tool) =>
      layerVariants(tool.id.slice('layer:'.length)),
    );
    expect(variants.length).toBeGreaterThan(80);
    expect(
      missing(
        variants.flatMap(({ kind, value, name }) =>
          saidBy(`${kind}, ${value}`, [name]),
        ),
      ),
    ).toEqual([]);
    const said = [
      ...variants.map(({ name }) => name),
      ...new Set(
        layerTools
          .filter(
            (tool) => !layerVariants(tool.id.slice('layer:'.length)).length,
          )
          .map(({ name }) => name),
      ),
    ].map((name) => ko[name] ?? name);
    expect(said.filter((name, at) => said.indexOf(name) !== at)).toEqual([]);
  });

  it('names and describes every feature, and every group of them', () => {
    expect(
      missing([
        ...FEATURES.flatMap((feature) =>
          saidBy(`feature ${feature.id}`, [feature.name, feature.description]),
        ),
        ...FEATURE_GROUPS.flatMap((group) =>
          saidBy(`feature group ${group.id}`, [group.label]),
        ),
      ]),
    ).toEqual([]);
  });

  it('names every text to add', () => {
    expect(
      missing(
        textPresets.flatMap((preset) =>
          saidBy(`text preset ${preset.id}`, [preset.name]),
        ),
      ),
    ).toEqual([]);
  });

  it('names every brush', () => {
    expect(
      missing([
        ...BRUSH_GROUPS.flatMap((group) =>
          saidBy(`brush group ${group.id}`, [group.name]),
        ),
        ...OUR_BRUSHES.flatMap((brush) =>
          saidBy(`brush ${brush.id}`, [brush.name]),
        ),
      ]),
    ).toEqual([]);
  });

  it('says every text the package says through t', () => {
    expect(literals.length).toBeGreaterThan(0);
    expect(
      missing(literals.filter(({ text }) => !text.includes('${'))),
    ).toEqual([]);
  });

  it('finds no text built from parts', () => {
    // `t(`${count} photos`)` has no key: write t('{count} photos', { count }).
    const built = literals
      .filter(({ text }) => text.includes('${'))
      .map(({ where, text }) => `${where}: ${text}`);
    expect(built).toEqual([]);
  });

  it('says every summary of every layer, however its settings are', () => {
    // A layer lists its changed settings by their labels and options, which
    // the engine's Korean (engine.ts) says. Catches keys handed to `t` in a
    // variable: `t(LABELS[key])`.
    expect(missing(layerTools.flatMap((tool) => asked(tool)))).toEqual([]);
    // Every layer with every setting: under a second alone, longer on a busy machine.
  }, 30_000);

  it('keeps a summary in English as it was written', () => {
    // English is the text itself: nothing is lost on the way through `t`.
    const text = getTool('layer:text');
    const english: Translate = (said, vars) => fillText(said, vars);
    expect(
      text?.summarize({ ...defaultValues(text), text: 'Hello' }, english),
    ).toBe('“Hello”');
  });
});
