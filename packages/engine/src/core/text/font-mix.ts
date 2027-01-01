import type { RunStyle, TextRun } from './text-runs';

/*
 * Fonts mixed into one (Illustrator's Composite Fonts): a text's Latin,
 * numbers, marks, Chinese characters and kana each in a font of their own,
 * at their own size and height beside its Hangul. Kept as one text, so a
 * run, a style and a library carry it as any other setting:
 * `latin "g:Inter" size 105 rise -2; digits "g:Roboto" weight 500`.
 * Before it is laid out a mix is spelled out as the runs a hand would have
 * made, so everything that reads runs draws it alike. Pure.
 */

/** The kinds of letters a mix sets apart; the rest are in the text's own font. */
export const MIX_KINDS = [
  'latin',
  'digits',
  'marks',
  'wide',
  'hanja',
  'kana',
] as const;
export type MixKind = (typeof MIX_KINDS)[number];

/** How one kind of letters is set. */
export type MixPart = {
  font: string;
  /** Left out: the text's own weight. */
  weight?: number;
  /** %, of the letters beside them. */
  size?: number;
  /** Raised, % of the size of the letters beside them; below zero lowers. */
  rise?: number;
  /** How wide, %. */
  width?: number;
};
export type FontMix = Partial<Record<MixKind, MixPart>>;

const LIMITS = {
  weight: [100, 900],
  size: [1, 1000],
  rise: [-500, 500],
  width: [1, 1000],
} as const;
type Measure = keyof typeof LIMITS;
/** What a measure is when nothing says it: as the letters beside them. */
const AS_IS: Partial<Record<Measure, number>> = {
  size: 100,
  rise: 0,
  width: 100,
};

const mixes = new Map<string, FontMix>();

/** The mix a value says; what isn't one of it is left out. */
export function parseFontMix(value: unknown): FontMix {
  if (typeof value !== 'string' || !value) return {};
  const known = mixes.get(value);
  if (known) return known;
  const mix: FontMix = {};
  const part = /(\w+)\s+"([^"]{1,80})"([^;"]*)/g;
  for (const [, kind, font, rest] of value.matchAll(part)) {
    if (!(MIX_KINDS as readonly string[]).includes(kind)) continue;
    const made: MixPart = { font };
    for (const [, key, number] of rest.matchAll(/([a-z]+)\s+(-?\d*\.?\d+)/g)) {
      if (!(key in LIMITS)) continue;
      const [least, most] = LIMITS[key as Measure];
      const held = Math.min(most, Math.max(least, Number(number)));
      const kept =
        key === 'weight'
          ? Math.round(held / 100) * 100
          : Math.round(held * 100) / 100;
      if (kept !== AS_IS[key as Measure]) made[key as Measure] = kept;
    }
    mix[kind as MixKind] = made;
  }
  if (mixes.size > 500) mixes.clear();
  mixes.set(value, mix);
  return mix;
}

/** A mix as a text keeps it; '' for none. */
export const fontMixText = (mix: FontMix): string =>
  MIX_KINDS.flatMap((kind) => {
    const part = mix[kind];
    if (!part?.font || part.font.includes('"')) return [];
    const measures = (Object.keys(LIMITS) as Measure[]).flatMap((key) =>
      part[key] === undefined || part[key] === AS_IS[key]
        ? []
        : [` ${key} ${part[key]}`],
    );
    return [`${kind} "${part.font}"${measures.join('')}`];
  }).join('; ');

/** A mix's fonts, each once. */
export const mixFonts = (value: unknown): string[] => [
  ...new Set(Object.values(parseFontMix(value)).map(({ font }) => font)),
];

/** The mix with one font in place of another. */
export const replaceInMix = (value: unknown, from: string, to: string) =>
  fontMixText(
    Object.fromEntries(
      Object.entries(parseFontMix(value)).map(([kind, part]) => [
        kind,
        part.font === from ? { ...part, font: to } : part,
      ]),
    ),
  );

const HANGUL = /[\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\uac00-\ud7ff]/;
const KANA = /[\u3031-\u3035\u3041-\u30ff\u31f0-\u31ff\uff66-\uff9f]/;
const HANJA =
  /[\u2e80-\u2fdf\u3005-\u3007\u3021-\u3029\u3038-\u303b\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u{20000}-\u{3ffff}]/u;
const WIDE =
  /[\u3000-\u3004\u3008-\u3020\u3030\u303d\uff01-\uff65\uffe0-\uffe6]/;
const DIGIT = /[0-9]/;
const LATIN = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u;
/** Goes with the letter before: accents, joiners, a picture's color. */
const JOINS = /\p{M}|\u200d|[\u{1f3fb}-\u{1f3ff}]/u;
const PICTURE = /\p{Emoji_Presentation}/u;
const MARK = /[\p{P}\p{S}]/u;
/** Marks of what follows them: opening ones, a currency, a number's sign. */
const OPENS = /[\p{Ps}\p{Pi}\p{Sc}#@]/u;

/** Marks that come in twos, each with the one that closes it; a straight quote closes itself. */
const PAIRS = new Map([
  ['(', ')'],
  ['[', ']'],
  ['{', '}'],
  ['“', '”'],
  ['‘', '’'],
  ['«', '»'],
  ['‹', '›'],
  ['"', '"'],
]);

/** Where each pair on a line opens and closes. */
function pairsIn(letters: readonly string[]): [open: number, close: number][] {
  const pairs: [number, number][] = [];
  let open: number[] = [];
  letters.forEach((letter, at) => {
    if (letter === '\n') {
      open = [];
      return;
    }
    let from = open.length - 1;
    while (from >= 0 && PAIRS.get(letters[open[from]]) !== letter) from--;
    if (from >= 0) {
      pairs.push([open[from], at]);
      open.length = from;
    } else if (PAIRS.has(letter)) open.push(at);
  });
  return pairs;
}

type Seen = MixKind | 'own' | 'joins' | 'mark' | 'opening' | 'space';

function kindOf(letter: string): Seen {
  if (DIGIT.test(letter)) return 'digits';
  if (HANGUL.test(letter)) return 'own';
  if (JOINS.test(letter)) return 'joins';
  if (LATIN.test(letter)) return 'latin';
  if (/\s/.test(letter) && letter !== '\u3000') return 'space';
  if (KANA.test(letter)) return 'kana';
  if (HANJA.test(letter)) return 'hanja';
  if (WIDE.test(letter)) return 'wide';
  if (PICTURE.test(letter)) return 'own';
  if (MARK.test(letter)) return OPENS.test(letter) ? 'opening' : 'mark';
  return 'own';
}

/**
 * Which part of its mix each letter is set by; null: the text's own font.
 * Numbers a mix doesn't say are as its Latin; marks it doesn't say as the
 * letter they belong to ("Hello, 안녕." has a Latin comma and a Korean full
 * stop), a pair of them as what is in it, in the text's own font when some
 * of that is; and a space as the letters on both its sides when they are
 * alike.
 */
export function mixParts(
  letters: readonly string[],
  mixOf: (at: number) => FontMix,
): (MixPart | null)[] {
  const seen = letters.map(kindOf);
  const parts: (MixPart | null | undefined)[] = seen.map((kind, at) => {
    const mix = mixOf(at);
    if (kind === 'digits') return mix.digits ?? mix.latin ?? null;
    if (kind === 'mark' || kind === 'opening') return mix.marks;
    if (kind === 'joins' || kind === 'space') return undefined;
    return kind === 'own' ? null : (mix[kind] ?? null);
  });
  // What is said of a pair holds for both: the ones in it first.
  for (const [open, close] of pairsIn(letters)) {
    if (parts[open] !== undefined || parts[close] !== undefined) continue;
    const inside = parts
      .slice(open + 1, close)
      .filter((part) => part !== undefined);
    if (!inside.length) continue;
    const part = inside.includes(null) ? null : inside[0];
    parts[open] = part;
    parts[close] = part;
  }
  const isLineEnd = (at: number) => letters[at] === '\n';
  /** The nearest letter that way with a part of its own, on its line. */
  const beside = (from: number, by: 1 | -1) => {
    for (let at = from + by; at >= 0 && at < letters.length; at += by) {
      if (isLineEnd(at)) return undefined;
      if (seen[at] !== 'space' && parts[at] !== undefined) return parts[at];
    }
    return undefined;
  };
  // Opening marks from the end back, the rest from the start on: a row of
  // marks goes with one letter.
  for (let at = letters.length - 1; at >= 0; at--) {
    if (seen[at] === 'opening' && parts[at] === undefined) {
      const next = at + 1 < letters.length ? parts[at + 1] : undefined;
      parts[at] = next !== undefined ? next : beside(at, 1);
    }
  }
  let before: MixPart | null | undefined;
  for (let at = 0; at < letters.length; at++) {
    if (isLineEnd(at)) before = undefined;
    else if (seen[at] === 'joins') parts[at] = at ? parts[at - 1] : null;
    else if (seen[at] !== 'space') {
      if (parts[at] === undefined) {
        parts[at] = before !== undefined ? before : (beside(at, 1) ?? null);
      }
      before = parts[at];
    }
  }
  let last: MixPart | null | undefined;
  for (let at = 0; at < letters.length; at++) {
    if (seen[at] !== 'space') {
      last = parts[at];
      continue;
    }
    let next = at + 1;
    while (next < letters.length && seen[next] === 'space') next++;
    const after = next < letters.length ? parts[next] : last;
    parts[at] = last !== undefined && last === after ? last : null;
  }
  return parts.map((part) => part ?? null);
}

/**
 * A run with its mix spelled out. `beside`: how its letters would be set
 * with no mix, which the lines are spaced by: a font mixed in is as large
 * as it has to be, and opens no line.
 */
export type SpelledRun = TextRun & { beside?: RunStyle };

/** A run's letters set by a part of a mix. */
function styledBy(
  style: RunStyle,
  part: MixPart,
  layerShift: number,
): RunStyle & { beside: RunStyle } {
  const size = (part.size ?? 100) / 100;
  // A shift is a share of the letters' own size: kept where it was.
  const shift = ((style.baselineShift ?? layerShift) + (part.rise ?? 0)) / size;
  return {
    ...style,
    font: part.font,
    ...(part.weight === undefined ? {} : { weight: part.weight }),
    ...(size === 1 ? {} : { scale: (style.scale ?? 100) * size }),
    ...(shift ? { baselineShift: shift } : {}),
    ...(part.width === undefined
      ? {}
      : {
          horizontalScale: ((style.horizontalScale ?? 100) * part.width) / 100,
        }),
    // Its own font's axes are no other font's.
    variations: '',
    beside: style,
  };
}

/** Whether a text, or letters of it, are in fonts mixed. */
export const isMixed = (layer: { mix?: unknown }, runs: readonly TextRun[]) =>
  !!layer.mix || runs.some((run) => !!run.mix);

/**
 * A text's runs with its mixes spelled out: the same letters set the same,
 * with no mix left. Letters a run sets in a font of its own are in that
 * font alone, unless the run mixes others into it. `layerShift`: what the
 * layer itself raises its letters by, %.
 */
export function spelledRuns(
  text: string,
  layer: { mix?: unknown },
  runs: readonly TextRun[],
  layerShift = 0,
): readonly SpelledRun[] {
  if (!isMixed(layer, runs)) return runs;
  const letters = Array.from(text);
  const ordered = [...runs].sort((a, b) => a.start - b.start);
  const own = parseFontMix(layer.mix);
  const none: FontMix = {};
  const plain: { style: RunStyle; mix: FontMix } = { style: {}, mix: own };
  const overs: { style: RunStyle; mix: FontMix }[] = new Array(
    letters.length,
  ).fill(plain);
  for (const { start, end, mix, ...style } of ordered) {
    const over = {
      style,
      mix:
        mix === undefined
          ? style.font === undefined
            ? own
            : none
          : parseFontMix(mix),
    };
    overs.fill(over, start, Math.min(end, letters.length));
  }
  const parts = mixParts(letters, (at) => overs[at].mix);
  const out: SpelledRun[] = [];
  let start = 0;
  for (let at = 1; at <= letters.length; at++) {
    if (
      at < letters.length &&
      overs[at] === overs[start] &&
      parts[at] === parts[start]
    ) {
      continue;
    }
    const part = parts[start];
    const { style } = overs[start];
    const made = part ? styledBy(style, part, layerShift) : style;
    if (Object.keys(made).length) out.push({ ...made, start, end: at });
    start = at;
  }
  return out;
}
