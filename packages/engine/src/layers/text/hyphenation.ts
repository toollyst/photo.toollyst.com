import {
  HYPHEN_RULES,
  type Hyphenator,
  type HyphenRules,
  readHyphenation,
} from '../../core/text/hyphenate';
import { sha256 } from '../../models/fetch';

/*
 * The hyphenation patterns text breaks words by (Photoshop's Hyphenate),
 * from the hyph-utf8 project (TeX's patterns) on jsDelivr at a fixed
 * commit, each file checked against its SHA-256. English (USA) is Liang's
 * and Kuiken's, free to copy with its notice kept; the others are MIT.
 * Loaded on the thread that lays text out, the first time a paragraph asks
 * for its language; until then its words don't break.
 */

const BASE =
  'https://cdn.jsdelivr.net/gh/hyphenation/tex-hyphen@5684c0f51c0b81133db2efbe60a408b4155a3ff5/hyph-utf8/tex/generic/hyph-utf8/patterns/txt/';

type PatternFile = { name: string; sha256: string };

/** Each language's patterns and, where it has them, its exceptions. */
const FILES = {
  'en-us': {
    patterns: {
      name: 'hyph-en-us.pat.txt',
      sha256:
        '0f57318b878b132547ae92db39a6e1d1cf2a05d9008874955d6ecb910007a463',
    },
    exceptions: {
      name: 'hyph-en-us.hyp.txt',
      sha256:
        '5e785c27e151f878c312991d937b5582615b77737ab30bac413d5967d6aa21da',
    },
  },
  'en-gb': {
    patterns: {
      name: 'hyph-en-gb.pat.txt',
      sha256:
        '651b89b4a0d4051995db8586e81ab109a4c7395d7706c06483893ebab5af013b',
    },
    exceptions: {
      name: 'hyph-en-gb.hyp.txt',
      sha256:
        '947b7b8e76f6a0d8ebe296178ff92ad624e4912ffbaaf59b26f81a395124e366',
    },
  },
  de: {
    patterns: {
      name: 'hyph-de-1996.pat.txt',
      sha256:
        '0570839683e4843a6210b188e2a586fe06f2b6b73952ec8106a634209d735adb',
    },
  },
  fr: {
    patterns: {
      name: 'hyph-fr.pat.txt',
      sha256:
        'fd40a89e9e8eb0784a0919e50378814843e44afa41c5beaf0a85f6562820f6c2',
    },
  },
  es: {
    patterns: {
      name: 'hyph-es.pat.txt',
      sha256:
        '7ae8fa8d6a61ea4111c4a0412d019b62e7c07a62673121d0b711c5bc08d8e00c',
    },
  },
  it: {
    patterns: {
      name: 'hyph-it.pat.txt',
      sha256:
        'ce650cffad4e81ecaf04591f3274a8ed909e82c587698c55e33b00e2aa7746de',
    },
  },
} satisfies Record<string, { patterns: PatternFile; exceptions?: PatternFile }>;

export type HyphenLanguage = keyof typeof FILES;

/** The languages words break in, as Photoshop names them. */
export const HYPHEN_LANGUAGES: { value: HyphenLanguage; label: string }[] = [
  { value: 'en-us', label: 'English: USA' },
  { value: 'en-gb', label: 'English: UK' },
  { value: 'de', label: 'German' },
  { value: 'fr', label: 'French' },
  { value: 'es', label: 'Spanish' },
  { value: 'it', label: 'Italian' },
];

const languageOf = (value: unknown): HyphenLanguage =>
  typeof value === 'string' && value in FILES
    ? (value as HyphenLanguage)
    : 'en-us';

const held = new Map<HyphenLanguage, Hyphenator>();
const loading = new Map<HyphenLanguage, Promise<void>>();

async function read(file: PatternFile): Promise<string> {
  const response = await fetch(`${BASE}${file.name}`);
  if (!response.ok) throw new Error(`${file.name}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if ((await sha256(bytes)) !== file.sha256) {
    throw new Error(`${file.name} is not the file it should be.`);
  }
  return new TextDecoder().decode(bytes);
}

/** A language's hyphenator once loaded on this thread; null before. */
export const heldHyphenator = (language: unknown): Hyphenator | null =>
  held.get(languageOf(language)) ?? null;

/** Loads a language's patterns on this thread, once; a failure is tried again next time. */
export function loadHyphenation(language: unknown): Promise<void> {
  const lang = languageOf(language);
  if (held.has(lang)) return Promise.resolve();
  let ready = loading.get(lang);
  if (!ready) {
    const files: { patterns: PatternFile; exceptions?: PatternFile } =
      FILES[lang];
    ready = Promise.all([
      read(files.patterns),
      files.exceptions ? read(files.exceptions) : '',
    ])
      .then(([patterns, exceptions]) => {
        held.set(lang, readHyphenation(patterns, exceptions));
      })
      .catch(() => {
        // Its words stay whole; asked again, it loads again.
      })
      .finally(() => loading.delete(lang));
    loading.set(lang, ready);
  }
  return ready;
}

type Props = Record<string, unknown>;

const runsOf = (props: Props) =>
  Array.isArray(props.runs) ? (props.runs as Props[]) : [];

/** Whether any of a text layer's paragraphs breaks words. */
export const hyphenates = (props: Props) =>
  props.repeat !== true &&
  (props.hyphenate === true ||
    runsOf(props).some((run) => run.hyphenate === true));

/** Loads what a text layer's paragraphs break their words by, if any do. */
export const ensureHyphenation = (props: Props): Promise<void> =>
  hyphenates(props) ? loadHyphenation(props.hyphenLanguage) : Promise.resolve();

/** A paragraph's rules, from its settings (or the layer's). */
export const hyphenRulesOf = (settings: Props): HyphenRules => {
  const count = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.round(value)
      : fallback;
  return {
    minWord: count(settings.hyphenMinWord, HYPHEN_RULES.minWord),
    afterFirst: count(settings.hyphenAfterFirst, HYPHEN_RULES.afterFirst),
    beforeLast: count(settings.hyphenBeforeLast, HYPHEN_RULES.beforeLast),
    capitalized:
      typeof settings.hyphenCapitalized === 'boolean'
        ? settings.hyphenCapitalized
        : HYPHEN_RULES.capitalized,
  };
};
