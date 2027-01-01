import type { FontFile } from '@photo/doc';
import {
  FILE_FONT,
  type FontFamily,
  type FontKind,
  GOOGLE_FONT,
  GOOGLE_FONTS,
  LOCAL_FONT,
} from '@photo/engine';
import type { InstalledFont } from '@photo/platform';

import { msg } from '../../../shared/i18n';
import { MIX_FONT, type NamedMix } from '../model/font-mixes';

/*
 * The fonts to pick from, and those found among them: Google's, the ones on
 * the device and the files the photo holds, a family once however many
 * faces it has.
 */

export type FontFrom = 'plain' | 'google' | 'device' | 'file' | 'mix';

export type FontChoice = {
  /** What a text's `font` is set to. */
  value: string;
  name: string;
  from: FontFrom;
  /** What else it is found by: its name in its own language. */
  also?: string;
  kind?: FontKind;
  scripts?: readonly string[];
  /** The font it shows itself in, when `value` is none: a mix's own. */
  face?: string;
  /** The faces of a family on the device, each a font of its own. */
  faces?: readonly InstalledFont[];
};

/** The device's own six, whatever is installed. */
const PLAIN: readonly FontChoice[] = [
  { value: 'sans', name: msg('Sans'), from: 'plain', kind: 'sans-serif' },
  { value: 'serif', name: msg('Serif'), from: 'plain', kind: 'serif' },
  { value: 'mono', name: msg('Mono'), from: 'plain', kind: 'monospace' },
  { value: 'impact', name: msg('Impact'), from: 'plain', kind: 'display' },
  {
    value: 'hand',
    name: msg('Handwritten'),
    from: 'plain',
    kind: 'handwriting',
  },
  { value: 'rounded', name: msg('Rounded'), from: 'plain', kind: 'sans-serif' },
];

/** Families people know by another name than Google's. */
const ALSO: Readonly<Record<string, string>> = {
  'Black Han Sans': '검은고딕',
  'Cute Font': '귀여운폰트',
  'Do Hyeon': '도현',
  Dokdo: '독도',
  Dongle: '동글',
  'East Sea Dokdo': '동해독도',
  Gaegu: '개구',
  'Gamja Flower': '감자꽃',
  'Gowun Batang': '고운바탕',
  'Gowun Dodum': '고운돋움',
  Gugi: '구기',
  Hahmlet: '함렛',
  'Hi Melody': '하이멜로디',
  Jua: '주아',
  'Kirang Haerang': '기랑해랑',
  'Nanum Brush Script': '나눔손글씨 붓',
  'Nanum Gothic': '나눔고딕',
  'Nanum Gothic Coding': '나눔고딕 코딩',
  'Nanum Myeongjo': '나눔명조',
  'Nanum Pen Script': '나눔손글씨 펜',
  'Noto Sans JP': '源ノ角ゴシック',
  'Noto Sans KR': '본고딕 노토산스',
  'Noto Serif JP': '源ノ明朝',
  'Noto Serif KR': '본명조 노토세리프',
  'Poor Story': '서툰이야기',
  'Single Day': '싱글데이',
  'Song Myung': '송명',
  Stylish: '스타일리시',
  Sunflower: '해바라기',
  'Yeon Sung': '연성',
};

const PICKS = new Set(GOOGLE_FONTS.map(({ family }) => family));

export type FontSources = {
  /** Google's list; the ones offered first while it isn't here. */
  google: readonly FontFamily[];
  installed: readonly InstalledFont[];
  files: readonly FontFile[];
  /** Fonts mixed into one, where a text may have them. */
  mixes?: readonly NamedMix[];
};

const googleChoice = ({
  family,
  kind,
  scripts,
}: Pick<FontFamily, 'family' | 'kind' | 'scripts'>): FontChoice => ({
  value: `${GOOGLE_FONT}${family}`,
  name: family,
  from: 'google',
  kind,
  scripts,
  ...(ALSO[family] ? { also: ALSO[family] } : {}),
});

/** A face people read by: a regular one, upright. */
const plainFace = (faces: readonly InstalledFont[]) =>
  faces.find(({ style }) => /^(regular|book|roman|normal|w4)$/i.test(style)) ??
  faces.find(({ style }) => !/italic|oblique/i.test(style)) ??
  faces[0];

const deviceChoices = (installed: readonly InstalledFont[]): FontChoice[] => {
  const families = new Map<string, InstalledFont[]>();
  for (const font of installed) {
    const faces = families.get(font.family);
    if (faces) faces.push(font);
    else families.set(font.family, [font]);
  }
  return [...families].map(([family, faces]) => ({
    value: `${LOCAL_FONT}${plainFace(faces).name}`,
    name: family || faces[0].fullName,
    from: 'device',
    faces,
  }));
};

/** Every font there is to pick, by where it is from. */
export function fontChoices({
  google,
  installed,
  files,
  mixes = [],
}: FontSources) {
  const list: FontChoice[] = google.length
    ? google.map(googleChoice)
    : GOOGLE_FONTS.map(({ family }) => ({
        value: `${GOOGLE_FONT}${family}`,
        name: family,
        from: 'google',
      }));
  return {
    plain: PLAIN,
    mixes: mixes.map(
      ({ name, font }): FontChoice => ({
        value: `${MIX_FONT}${name}`,
        name,
        from: 'mix',
        face: font,
      }),
    ),
    google: list,
    device: deviceChoices(installed),
    files: files.map(
      ({ id, name }): FontChoice => ({
        value: `${FILE_FONT}${id}`,
        name,
        from: 'file',
      }),
    ),
  };
}

export type FontChoices = ReturnType<typeof fontChoices>;

/** Whether a choice is what a font value names: a family on the device by any of its faces. */
export const isChoice = (choice: FontChoice, value: unknown) =>
  choice.value === value ||
  (choice.faces?.some(({ name }) => `${LOCAL_FONT}${name}` === value) ?? false);

/** The choice a font value names; null for one that isn't here. */
export const choiceOf = (choices: FontChoices, value: unknown) =>
  [...choices.plain, ...choices.google, ...choices.device, ...choices.files]
    // The usual ones first: the list is long.
    .find((choice) => isChoice(choice, value)) ?? null;

/** What a font value is called without its list: its family, or its file's PostScript name. */
export const fontName = (value: unknown): string => {
  const text = String(value);
  const plain = PLAIN.find((choice) => choice.value === text);
  if (plain) return plain.name;
  return /^[gla]:/.test(text) ? text.slice(2) : text;
};

export type FontFilter = {
  query: string;
  from: 'all' | 'device' | 'files' | 'starred';
  kind: FontKind | null;
  script: string | null;
};

export type FontSection = {
  id:
    | 'found'
    | 'mixes'
    | 'recent'
    | 'picks'
    | 'google'
    | 'device'
    | 'files'
    | 'starred';
  choices: readonly FontChoice[];
};

const flat = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\-_]+/g, '');

/** How well a choice's name is what was looked for: the lower the better; null when it isn't. */
function rank({ name, also }: FontChoice, query: string): number | null {
  const wanted = flat(query);
  const own = flat(name);
  if (own === wanted) return 0;
  if (own.startsWith(wanted)) return 1;
  if (
    name
      .toLowerCase()
      .split(/\s+/)
      .some((word) => word.startsWith(wanted))
  ) {
    return 2;
  }
  if (also && flat(also).includes(wanted)) return 2;
  if (own.includes(wanted)) return 3;
  // Each word anywhere: "serif noto".
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const all = `${name} ${also ?? ''}`.toLowerCase();
  return words.every((word) => all.includes(word)) ? 4 : null;
}

/** The fonts as they are listed: found by name in one list, else in their parts. */
export function fontSections(
  choices: FontChoices,
  { query, from, kind, script }: FontFilter,
  {
    recent,
    starred,
  }: { recent: readonly string[]; starred: readonly string[] },
): FontSection[] {
  const fits = (choice: FontChoice) =>
    (!kind || choice.kind === kind) &&
    // What a font on the device has letters for isn't known: it stays when it was asked for.
    (!script ||
      (choice.scripts?.includes(script) ??
        (from !== 'all' || choice.from !== 'google')));
  const named = (values: readonly string[]) => {
    const all = [
      ...choices.plain,
      ...choices.mixes,
      ...choices.google,
      ...choices.device,
      ...choices.files,
    ];
    return values.flatMap(
      (value) => all.find((choice) => isChoice(choice, value)) ?? [],
    );
  };
  const sections: FontSection[] =
    from === 'starred'
      ? [{ id: 'starred', choices: named(starred).filter(fits) }]
      : from === 'device'
        ? [{ id: 'device', choices: choices.device.filter(fits) }]
        : from === 'files'
          ? [{ id: 'files', choices: choices.files }]
          : [
              // Used a moment ago, they are here whatever is asked for.
              { id: 'recent', choices: query ? [] : named(recent) },
              { id: 'mixes', choices: choices.mixes },
              { id: 'files', choices: choices.files },
              {
                id: 'picks',
                choices: [
                  ...choices.plain,
                  ...choices.google.filter(({ name }) => PICKS.has(name)),
                ].filter(fits),
              },
              { id: 'device', choices: choices.device.filter(fits) },
              {
                id: 'google',
                choices: choices.google.filter(
                  (choice) => !PICKS.has(choice.name) && fits(choice),
                ),
              },
            ];
  if (!query.trim()) return sections.filter((each) => each.choices.length);
  const seen = new Set<string>();
  const found = sections
    .flatMap((section) => section.choices)
    .flatMap((choice) => {
      const at = rank(choice, query);
      if (at === null || seen.has(choice.value)) return [];
      seen.add(choice.value);
      return [{ choice, at }];
    })
    .sort((a, b) => a.at - b.at);
  return found.length
    ? [{ id: 'found', choices: found.map(({ choice }) => choice) }]
    : [];
}

/** Whose letters a text has, when a font has to have them: the first that isn't Latin. */
export function scriptOf(text: string): string | null {
  if (/[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/.test(text)) return 'korean';
  if (/[\u3040-\u30ff]/.test(text)) return 'japanese';
  if (/[\u4e00-\u9fff]/.test(text)) return 'chinese-simplified';
  if (/[\u0400-\u04ff]/.test(text)) return 'cyrillic';
  if (/[\u0370-\u03ff]/.test(text)) return 'greek';
  if (/[\u0590-\u05ff]/.test(text)) return 'hebrew';
  if (/[\u0600-\u06ff]/.test(text)) return 'arabic';
  if (/[\u0e00-\u0e7f]/.test(text)) return 'thai';
  if (/[\u0900-\u097f]/.test(text)) return 'devanagari';
  return null;
}
