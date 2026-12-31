import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ASPECT_OPTIONS,
  BLEND_MODES,
  COMMON_PIXEL_PROPS,
  FILTER_LOOKS,
  FIXED_ASPECT_OPTIONS,
  FORMAT_OPTIONS,
  LAYOUT_OPTIONS,
  LAYOUTS,
  type LayerSpec,
  layerSchema,
  layerSpecs,
  layerTool,
  MASK_PROPS,
  MIXER_BANDS,
  MODEL_ITEMS,
  notOnCanvas,
  type Option,
  type PropSchema,
  plainText,
  REGION_PROPS,
  SPELLING_LANGUAGES,
  TEXT_FONTS,
  TEXT_POSITIONS,
  type Translate,
} from '@photo/engine';
import { ko } from '@photo/locale-ko';
import { describe, expect, it } from 'vitest';

import { srcOf } from './sources';

const ENGINE = srcOf('engine');

/** A text of the engine and where it is written. */
type Said = { where: string; text: string };

/** Names that read the same in Korean: file formats, LUT and paper sizes. */
const NAMES = new Set([
  'JPEG',
  'PNG',
  'WebP',
  'AVIF',
  'TIFF',
  'OpenEXR',
  'RGB',
  'GIF',
  'PDF',
  'LUT',
  'A4',
  'A5',
]);

/** Numbers, ratios and units ("16:9", "90°") have no words to say. */
const hasWords = (text: string) => /[A-Za-z]/.test(text) && !NAMES.has(text);

/** Option labels and the headings they are listed under. Fonts keep their names. */
const optionsOf = (
  where: string,
  options: readonly Option[],
  fonts = false,
): Said[] =>
  options.flatMap((option) => [
    ...(fonts ? [] : [{ where, text: option.label }]),
    ...(option.group ? [{ where, text: option.group }] : []),
  ]);

const propsOf = (where: string, schema: PropSchema): Said[] =>
  Object.entries(schema).flatMap(([key, spec]) => {
    const at = `${where}.${key}`;
    return [
      { where: at, text: spec.label },
      ...(spec.hint ? [{ where: at, text: spec.hint }] : []),
      ...(spec.type === 'text' && spec.placeholder
        ? [{ where: at, text: spec.placeholder }]
        : []),
      ...(spec.type === 'select'
        ? optionsOf(at, spec.options, spec.preview === 'font')
        : []),
    ];
  });

/** What the places a layer lets be dragged on the photo are called. */
const placesOf = ({ kind, handles, places = [] }: LayerSpec): Said[] =>
  [...(handles?.type === 'points' ? handles.points : []), ...places].map(
    ({ label }) => ({ where: `${kind} point`, text: label }),
  );

/** Every layer kind, with the props its role adds (opacity, blend, mask). */
const layers: Said[] = Object.values(layerSpecs).flatMap((spec) => [
  { where: spec.kind, text: spec.label },
  { where: spec.kind, text: spec.description },
  ...propsOf(spec.kind, layerSchema(spec)),
  ...placesOf(spec),
]);

/** The lists tools and windows pick from on their own. */
const lists: Said[] = [
  ...propsOf('COMMON_PIXEL_PROPS', COMMON_PIXEL_PROPS),
  ...propsOf('MASK_PROPS', MASK_PROPS),
  ...propsOf('REGION_PROPS', REGION_PROPS),
  ...optionsOf('ASPECT_OPTIONS', ASPECT_OPTIONS),
  ...optionsOf('FIXED_ASPECT_OPTIONS', FIXED_ASPECT_OPTIONS),
  ...optionsOf('FORMAT_OPTIONS', FORMAT_OPTIONS),
  ...optionsOf('SPELLING_LANGUAGES', SPELLING_LANGUAGES),
  ...optionsOf('BLEND_MODES', BLEND_MODES),
  ...optionsOf('LAYOUT_OPTIONS', LAYOUT_OPTIONS),
  ...optionsOf('FILTER_LOOKS', FILTER_LOOKS),
  ...optionsOf('TEXT_POSITIONS', TEXT_POSITIONS),
  ...optionsOf('TEXT_FONTS', TEXT_FONTS, true),
  ...Object.values(LAYOUTS).map(({ label }) => ({
    where: 'LAYOUTS',
    text: label,
  })),
  ...MIXER_BANDS.map(({ label }) => ({ where: 'MIXER_BANDS', text: label })),
];

/** Texts with no Korean, each once, with the first place that says it. */
function missing(said: Said[]): string[] {
  const first = new Map<string, string>();
  for (const { where, text } of said) {
    if (hasWords(text) && !(text in ko) && !first.has(text)) {
      first.set(text, `${where}: ${text}`);
    }
  }
  return [...first.values()];
}

const sourcesOf = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcesOf(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });

// `status('…')`: what a slow layer says it is doing, shown on the canvas.
const STATUS = /\bstatus\(\s*(['"`])((?:\\[\s\S]|(?!\1)[^\\])*)\1/g;

const statuses: Said[] = sourcesOf(ENGINE).flatMap((file) =>
  [...readFileSync(file, 'utf8').matchAll(STATUS)].map((match) => ({
    where: file.slice(ENGINE.length + 1),
    text: match[2].replace(/\\(['"`\\])/g, '$1'),
  })),
);

/**
 * Where drawing a layer fails: its render, and what the render worker draws
 * it with. Why it failed is said on the layer's row and in Export (E-12).
 */
const DRAWN_BY = [
  'layers',
  'retouch',
  ...['assets', 'canvas', 'client', 'pipeline', 'sources', 'state']
    .concat(['mask/area', 'mask/mask', 'mask/mask-shapes', 'strokes/retouch'])
    .concat(
      ['depth', 'model-input', 'named', 'objects', 'people', 'sky'].map(
        (file) => join('models', file),
      ),
    )
    .map((file) => join('render', `${file}.ts`)),
];
// `Error('…')`, or a constant it says: `MISSING_… = '…'`, `stopped: '…'`.
const WHY =
  /(?:\bError\(|\bMISSING_\w+ =|\bstopped:)\s*(['"])((?:\\[\s\S]|(?!\1)[^\\\n])* [^\n]*?\.)\1/g;

/** Why a layer can't be drawn. One built from parts (a size, a count) stays English. */
const whys: Said[] = DRAWN_BY.flatMap((at) => {
  const path = join(ENGINE, at);
  return (at.endsWith('.ts') ? [path] : sourcesOf(path)).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(WHY)].map((match) => ({
      where: file.slice(ENGINE.length + 1),
      text: match[2].replace(/\\(['"\\])/g, '$1'),
    })),
  );
});

const korean: Translate = (text, vars) => plainText(ko[text] ?? text, vars);

describe('the Korean of the engine', () => {
  it('finds the texts it checks', () => {
    // An empty walk would pass everything below.
    expect(layers.length).toBeGreaterThan(300);
    expect(lists.length).toBeGreaterThan(100);
    expect(statuses.length).toBeGreaterThan(0);
  });

  it('says every layer, setting, hint and option', () => {
    expect(missing(layers)).toEqual([]);
  });

  it('says every shared option list and tool category', () => {
    expect(missing(lists)).toEqual([]);
  });

  it('says what a slow layer is doing', () => {
    // The worker has no translator: a message built from parts has no key.
    const built = statuses
      .filter(({ text }) => text.includes('${'))
      .map(({ where, text }) => `${where}: ${text}`);
    expect(built).toEqual([]);
    expect(missing(statuses)).toEqual([]);
  });

  it('says why a layer couldn’t be drawn', () => {
    expect(whys.length).toBeGreaterThan(40);
    expect(missing(whys)).toEqual([]);
    const refused = BLEND_MODES.flatMap(({ value }) => {
      const text = notOnCanvas(value);
      return text ? [{ where: value, text }] : [];
    });
    expect(missing(refused)).toEqual([]);
  });

  it('names every model on the device and what it does', () => {
    const texts = MODEL_ITEMS.flatMap((item) => [item.name, item.does]);
    expect(texts.filter((text) => !(text in ko))).toEqual([]);
  });

  it('names a manual layer by its kind', () => {
    for (const spec of Object.values(layerSpecs)) {
      const tool = layerTool(spec.kind, () => null);
      // English reads as it always did.
      expect(tool?.summarize({}, plainText)).toBe(`${spec.label} layer`);
      // Korean names the kind in Korean too.
      expect(tool?.summarize({}, korean)).toBe(
        plainText(ko['{label} layer'], { label: korean(spec.label) }),
      );
    }
  });
});
