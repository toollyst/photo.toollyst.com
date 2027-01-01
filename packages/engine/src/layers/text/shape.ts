import {
  type FontVariations,
  parseVariations,
} from '../../core/text/font-variations';
import { isUnseen } from '../../core/text/line-breaks';
import { isComplex, isCursive } from '../../core/text/scripts';
import { isColored, shapeRun } from './harfbuzz';
import type { OutlineFace, OutlineFont, OutlineGlyph } from './outline';
import { textAxes, variedGlyph } from './variable';

/*
 * OpenType features (ligatures, small caps, figures, alternates) for text
 * in a font whose files we read. A canvas can't turn them on or off, so
 * text that asks for any is set here from the font's own tables (GSUB
 * ligatures, single and alternate substitutions; GPOS or kern pairs) and
 * drawn from its outlines, the same in the worker and in vector files.
 * Contextual substitutions are not followed. Plain math on parsed fonts.
 */

/** What a text layer's values turn on; null when nothing past the canvas's own. */
export type TextFeatures = {
  /** Standard ligatures (on unless turned off). */
  liga: boolean;
  /** Feature tags to apply in order: dlig, figures, alternates, small caps. */
  tags: string[];
  smallCaps: 'off' | 'small' | 'all-small';
  /** Which alternate form each letter takes (Glyphs panel), 1 the first; 0 none. */
  alternate: number;
  /**
   * The axes a variable font is set at: its weight, then `variations`
   * (`textAxes`); left out without `variations`, as the canvas then draws it.
   */
  variation?: FontVariations;
};

const FIGURES: Record<string, string[]> = {
  lining: ['lnum'],
  oldstyle: ['onum'],
  tabular: ['lnum', 'tnum'],
  'tabular-oldstyle': ['onum', 'tnum'],
};

/** The features a text layer's values ask for; null when they are the defaults. */
export function textFeatures(
  props: Record<string, unknown>,
): TextFeatures | null {
  const ligatures = props.ligatures ?? 'standard';
  const smallCaps =
    props.smallCaps === 'small' || props.smallCaps === 'all-small'
      ? props.smallCaps
      : 'off';
  const figures = FIGURES[String(props.figures)] ?? [];
  const alternates =
    typeof props.alternates === 'string' && props.alternates !== 'none'
      ? [props.alternates]
      : [];
  const alternate =
    typeof props.alternate === 'number' && props.alternate > 0
      ? Math.round(props.alternate)
      : 0;
  const variation = Object.keys(parseVariations(props.variations)).length
    ? textAxes(props)
    : null;
  if (
    ligatures === 'standard' &&
    smallCaps === 'off' &&
    !figures.length &&
    !alternates.length &&
    !alternate &&
    !variation
  ) {
    return null;
  }
  return {
    liga: ligatures !== 'off',
    tags: [
      ...(ligatures === 'discretionary' ? ['dlig'] : []),
      ...figures,
      ...alternates,
      ...(smallCaps === 'all-small' ? ['c2sc'] : []),
      ...(smallCaps === 'off' ? [] : ['smcp']),
    ],
    smallCaps,
    alternate,
    ...(variation ? { variation } : {}),
  };
}

const covers = (face: OutlineFace, code: number) =>
  !face.ranges || face.ranges.some(([from, to]) => code >= from && code <= to);

/** The face that draws `char`, with its glyph; null when none has it. */
export function glyphOf(faces: OutlineFace[], char: string) {
  const code = char.codePointAt(0) ?? 0;
  for (const face of faces) {
    if (!covers(face, code) || isColored(face.font)) continue;
    const glyph = face.font.charToGlyph(char);
    if (glyph && glyph.index > 0) return { face, glyph };
  }
  return null;
}

/* The font's tables, as opentype.js parses them */

type Coverage =
  | { format: 1; glyphs: number[] }
  | { format: 2; ranges: { start: number; end: number; index: number }[] };

type Subtable = {
  substFormat?: number;
  coverage?: Coverage;
  deltaGlyphId?: number;
  substitute?: number[];
  alternateSets?: number[][];
  ligatureSets?: { ligGlyph: number; components: number[] }[][];
  /** An extension (type 7): the lookup it wraps. */
  lookupType?: number;
  extension?: Subtable;
};

type Gsub = {
  scripts: {
    tag: string;
    script: { defaultLangSys?: { featureIndexes: number[] } };
  }[];
  features: { tag: string; feature: { lookupListIndexes: number[] } }[];
  lookups: { lookupType: number; subtables: Subtable[] }[];
};

/** A font as shaping reads it: opentype.js's, its tables and glyphs. */
type ShapingFont = OutlineFont & {
  tables: { gsub?: Gsub };
  glyphs?: { get(index: number): OutlineGlyph | undefined };
  getKerningValue?(left: number, right: number): number;
};

/** Each glyph a coverage lists, with its place in the list. */
function covered(coverage: Coverage | undefined): [number, number][] {
  if (!coverage) return [];
  if (coverage.format === 1) return coverage.glyphs.map((g, i) => [g, i]);
  const out: [number, number][] = [];
  for (const { start, end, index } of coverage.ranges) {
    for (let g = start; g <= end; g++) out.push([g, index + g - start]);
  }
  return out;
}

/** The subtables of a feature's lookups, by type, extensions unwrapped. */
function subtablesOf(font: ShapingFont, tag: string) {
  const gsub = font.tables.gsub;
  const found: { type: number; table: Subtable }[] = [];
  if (!gsub?.scripts) return found;
  const scripts = gsub.scripts.filter(
    (script) => script.tag === 'latn' || script.tag === 'DFLT',
  );
  const lookups = new Set<number>();
  for (const { script } of scripts.length ? scripts : gsub.scripts) {
    for (const index of script.defaultLangSys?.featureIndexes ?? []) {
      const feature = gsub.features[index];
      if (feature?.tag !== tag) continue;
      for (const lookup of feature.feature.lookupListIndexes) {
        lookups.add(lookup);
      }
    }
  }
  for (const index of [...lookups].sort((a, b) => a - b)) {
    const lookup = gsub.lookups[index];
    if (!lookup) continue;
    for (const table of lookup.subtables) {
      if (lookup.lookupType === 7 && table.extension) {
        found.push({ type: table.lookupType ?? 0, table: table.extension });
      } else {
        found.push({ type: lookup.lookupType, table });
      }
    }
  }
  return found;
}

const singles = new WeakMap<object, Map<string, Map<number, number>>>();
const ligatures = new WeakMap<
  object,
  Map<string, Map<number, { components: number[]; by: number }[]>>
>();

/** A feature's one-for-one substitutions: single, or an alternate's first. */
function singleMap(font: ShapingFont, tag: string): Map<number, number> {
  let byTag = singles.get(font);
  if (!byTag) {
    byTag = new Map();
    singles.set(font, byTag);
  }
  let map = byTag.get(tag);
  if (map) return map;
  map = new Map();
  for (const { type, table } of subtablesOf(font, tag)) {
    for (const [glyph, i] of covered(table.coverage)) {
      if (map.has(glyph)) continue;
      if (type === 1) {
        const by =
          table.substFormat === 1
            ? (glyph + (table.deltaGlyphId ?? 0)) & 0xffff
            : table.substitute?.[i];
        if (by !== undefined) map.set(glyph, by);
      } else if (type === 3) {
        const by = table.alternateSets?.[i]?.[0];
        if (by !== undefined) map.set(glyph, by);
      }
    }
  }
  byTag.set(tag, map);
  return map;
}

/**
 * Each glyph's alternate forms, as the Glyphs panel shows them: the font's
 * Access All Alternates (`aalt`), else its stylistic alternates and
 * swashes. In order; a glyph with none is left out.
 */
function alternatesMap(font: ShapingFont): Map<number, number[]> {
  const cached = alternateForms.get(font);
  if (cached) return cached;
  const map = new Map<number, number[]>();
  const tags = subtablesOf(font, 'aalt').length ? ['aalt'] : ['salt', 'swsh'];
  for (const tag of tags) {
    for (const { type, table } of subtablesOf(font, tag)) {
      for (const [glyph, i] of covered(table.coverage)) {
        const forms =
          type === 1
            ? [
                table.substFormat === 1
                  ? (glyph + (table.deltaGlyphId ?? 0)) & 0xffff
                  : table.substitute?.[i],
              ]
            : type === 3
              ? (table.alternateSets?.[i] ?? [])
              : [];
        const list = map.get(glyph) ?? [];
        for (const form of forms) {
          if (form !== undefined && form !== glyph && !list.includes(form)) {
            list.push(form);
          }
        }
        if (list.length) map.set(glyph, list);
      }
    }
  }
  alternateForms.set(font, map);
  return map;
}

const alternateForms = new WeakMap<object, Map<number, number[]>>();

/**
 * How many alternate forms the letter `char` has in the faces (the first
 * that draws it), as the Glyphs panel offers them: `alternate` 1 to that.
 */
export function glyphAlternates(faces: OutlineFace[], char: string): number {
  const found = glyphOf(faces, char);
  if (!found) return 0;
  return (
    alternatesMap(found.face.font as ShapingFont).get(found.glyph.index)
      ?.length ?? 0
  );
}

/** A feature's ligatures, by their first glyph, longest first. */
function ligatureMap(font: ShapingFont, tag: string) {
  let byTag = ligatures.get(font);
  if (!byTag) {
    byTag = new Map();
    ligatures.set(font, byTag);
  }
  let map = byTag.get(tag);
  if (map) return map;
  map = new Map();
  for (const { type, table } of subtablesOf(font, tag)) {
    if (type !== 4) continue;
    for (const [glyph, i] of covered(table.coverage)) {
      const list = map.get(glyph) ?? [];
      for (const ligature of table.ligatureSets?.[i] ?? []) {
        list.push({ components: ligature.components, by: ligature.ligGlyph });
      }
      map.set(glyph, list);
    }
  }
  for (const list of map.values()) {
    list.sort((a, b) => b.components.length - a.components.length);
  }
  byTag.set(tag, map);
  return map;
}

/** How big small capitals made from capitals are, per em: about an x-height. */
export const MADE_SMALL_CAPS = 0.75;

/** A glyph as shaped: from `x` along the baseline, at `size` pixels. */
export type ShapedGlyph = {
  glyph: OutlineGlyph;
  face: OutlineFace;
  x: number;
  /** How far below the baseline it is set, in pixels: a mark under its letter. */
  y?: number;
  size: number;
};

type Unit = {
  face: OutlineFace;
  index: number;
  /** The letters it stands for. */
  text: string;
  scale: number;
  /** Feature tags that changed it. */
  by: Set<string>;
};

/**
 * Sets `text` at `px` with `features`: each letter's glyph from the face
 * that has it, ligatures joined, substitutions made, small caps made from
 * capitals where the font has none, then advanced, kerned and spaced (the
 * spacing after each glyph, as a canvas spaces). A letter no face has is
 * `missing`; white space no face has is a quarter em.
 */
export function shapeText(
  faces: OutlineFace[],
  text: string,
  px: number,
  features: TextFeatures,
  letterSpacing = 0,
  rtl = false,
): { glyphs: ShapedGlyph[]; width: number } | { missing: string } {
  if (rtl || isComplex(text)) {
    return shapeComplex(faces, text, px, features, letterSpacing, rtl);
  }
  const units: Unit[] = [];
  for (const char of text) {
    if (isUnseen(char)) continue;
    const found = glyphOf(faces, char);
    if (!found) {
      if (/\s/.test(char)) {
        units.push({
          face: faces[0],
          index: -1,
          text: char,
          scale: 1,
          by: new Set(),
        });
        continue;
      }
      return { missing: char };
    }
    units.push({
      face: found.face,
      index: found.glyph.index,
      text: char,
      scale: 1,
      by: new Set(),
    });
  }
  // Ligatures: standard, then discretionary, within one face.
  for (const tag of [
    ...(features.liga ? ['liga'] : []),
    ...(features.tags.includes('dlig') ? ['dlig'] : []),
  ]) {
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      const font = unit.face.font as ShapingFont;
      const candidates = ligatureMap(font, tag).get(unit.index);
      if (!candidates) continue;
      const match = candidates.find(({ components }) =>
        components.every((component, k) => {
          const next = units[i + 1 + k];
          return next && next.face === unit.face && next.index === component;
        }),
      );
      if (!match) continue;
      const joined = units.splice(i + 1, match.components.length);
      unit.index = match.by;
      unit.text += joined.map((each) => each.text).join('');
      unit.by.add(tag);
    }
  }
  for (const tag of features.tags) {
    if (tag === 'dlig') continue;
    for (const unit of units) {
      if (unit.index < 0) continue;
      const by = singleMap(unit.face.font as ShapingFont, tag).get(unit.index);
      if (by === undefined) continue;
      unit.index = by;
      unit.by.add(tag);
    }
  }
  // The alternate form chosen, where the letter has that many.
  if (features.alternate > 0) {
    for (const unit of units) {
      if (unit.index < 0) continue;
      const forms = alternatesMap(unit.face.font as ShapingFont).get(
        unit.index,
      );
      const by = forms?.[features.alternate - 1];
      if (by === undefined) continue;
      unit.index = by;
      unit.by.add('aalt');
    }
  }
  // Small caps the font lacks: its capitals, smaller.
  if (features.smallCaps !== 'off') {
    for (const unit of units) {
      if (unit.by.has('smcp') || unit.by.has('c2sc') || unit.text.length > 1) {
        continue;
      }
      const upper = unit.text.toUpperCase();
      const lower = unit.text.toLowerCase();
      const small =
        (upper !== unit.text && upper.length === 1) ||
        (features.smallCaps === 'all-small' && lower !== unit.text);
      if (!small) continue;
      const capital = glyphOf(faces, upper);
      if (!capital) continue;
      unit.face = capital.face;
      unit.index = capital.glyph.index;
      unit.scale = MADE_SMALL_CAPS;
    }
  }
  const glyphs: ShapedGlyph[] = [];
  let x = 0;
  let previous: Unit | null = null;
  for (const unit of units) {
    const font = unit.face.font as ShapingFont;
    const em = px / font.unitsPerEm;
    if (unit.index < 0) {
      x += px / 4 + letterSpacing;
      previous = null;
      continue;
    }
    const own = font.glyphs?.get(unit.index) ?? null;
    const glyph =
      own && features.variation
        ? variedGlyph(font, own, features.variation)
        : own;
    if (!glyph) {
      previous = null;
      continue;
    }
    if (
      previous &&
      previous.face === unit.face &&
      previous.scale === 1 &&
      unit.scale === 1
    ) {
      x += (font.getKerningValue?.(previous.index, unit.index) ?? 0) * em;
    }
    glyphs.push({ glyph, face: unit.face, x, size: px * unit.scale });
    x += (glyph.advanceWidth ?? 0) * em * unit.scale + letterSpacing;
    previous = unit;
  }
  return { glyphs, width: x };
}

/** What text is set with that asks for nothing more. */
export const PLAIN_FEATURES: TextFeatures = {
  liga: true,
  tags: [],
  smallCaps: 'off',
  alternate: 0,
};

/** Letters that take the font of what they follow. */
const FOLLOWS = /[\p{M}\p{Cf}]/u;
const ALL_FOLLOW = /^[\p{M}\p{Cf}]+$/u;

/**
 * Writing that joins or clusters, by HarfBuzz: each stretch in the face
 * that has its letters, from the right when `rtl`.
 */
function shapeComplex(
  faces: OutlineFace[],
  text: string,
  px: number,
  features: TextFeatures,
  letterSpacing: number,
  rtl: boolean,
): { glyphs: ShapedGlyph[]; width: number } | { missing: string } {
  const runs: { face: OutlineFace; text: string }[] = [];
  for (const char of text) {
    const last = runs[runs.length - 1];
    if (last && FOLLOWS.test(char)) {
      last.text += char;
      continue;
    }
    const face =
      glyphOf(faces, char)?.face ?? (/\s/.test(char) ? last?.face : null);
    if (!face) {
      // A joiner before the first letter is that letter's.
      if (!FOLLOWS.test(char)) return { missing: char };
      runs.push({ face: faces[0], text: char });
    } else if (last && (last.face === face || ALL_FOLLOW.test(last.text))) {
      last.face = face;
      last.text += char;
    } else runs.push({ face, text: char });
  }
  const asked = Object.fromEntries([
    ...(features.liga ? [] : [['liga', 0]]),
    ...features.tags.map((tag) => [tag, 1]),
    ...(features.alternate ? [['aalt', features.alternate]] : []),
  ]);
  const glyphs: ShapedGlyph[] = [];
  let x = 0;
  for (const run of rtl ? runs.reverse() : runs) {
    const font = run.face.font as ShapingFont;
    const em = px / font.unitsPerEm;
    const shaped = shapeRun(font, run.text, {
      rtl,
      features: asked,
      variation: features.variation,
    });
    if (!shaped) return { missing: Array.from(run.text)[0] };
    // Room goes after each cluster, and never between letters that join.
    const spaced = letterSpacing && !isCursive(run.text) ? letterSpacing : 0;
    shaped.forEach((each, i) => {
      const own = font.glyphs?.get(each.index);
      if (own) {
        glyphs.push({
          glyph: features.variation
            ? variedGlyph(font, own, features.variation)
            : own,
          face: run.face,
          x: x + each.dx * em,
          y: -each.dy * em,
          size: px,
        });
      }
      x += each.advance * em;
      if (shaped[i + 1]?.cluster !== each.cluster) x += spaced;
    });
  }
  return { glyphs, width: x };
}
