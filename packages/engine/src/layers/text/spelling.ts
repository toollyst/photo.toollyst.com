import { importCode } from '../../core/import-code';
import { sha256 } from '../../models/fetch';

/*
 * The dictionaries text is checked against (Illustrator's and Photoshop's
 * Check Spelling): Hunspell's English from SCOWL (wooorm's dictionary-en
 * and dictionary-en-gb, MIT and BSD) on jsDelivr at fixed versions, each
 * file checked against its SHA-256, read by nspell (MIT), loaded from
 * jsDelivr too. Loaded the first time text is checked in a language,
 * then kept for the visit.
 */

const NSPELL_URL = 'https://cdn.jsdelivr.net/npm/nspell@2.1.5/+esm';

type DictionaryFile = { url: string; sha256: string };

const DICTIONARIES = {
  'en-us': {
    aff: {
      url: 'https://cdn.jsdelivr.net/npm/dictionary-en@4.0.0/index.aff',
      sha256:
        '8ae1f19d4840d957728ad90555d5a8dff6cc5c046279c95ff0c00fc0a0136c7b',
    },
    dic: {
      url: 'https://cdn.jsdelivr.net/npm/dictionary-en@4.0.0/index.dic',
      sha256:
        'f0b1a234bd178bdd01875b2a392a9647f888b8fe879f79c52aae62c2759b3647',
    },
  },
  'en-gb': {
    aff: {
      url: 'https://cdn.jsdelivr.net/npm/dictionary-en-gb@3.0.0/index.aff',
      sha256:
        '8ae1f19d4840d957728ad90555d5a8dff6cc5c046279c95ff0c00fc0a0136c7b',
    },
    dic: {
      url: 'https://cdn.jsdelivr.net/npm/dictionary-en-gb@3.0.0/index.dic',
      sha256:
        '869fe17ba4ee4b5401c60a666ee2d6a3dcc237f460b7294435df1cc6a799aa57',
    },
  },
} satisfies Record<string, { aff: DictionaryFile; dic: DictionaryFile }>;

export type SpellingLanguage = keyof typeof DICTIONARIES;

/** The languages text is checked in, as the hyphenation's are named. */
export const SPELLING_LANGUAGES: { value: SpellingLanguage; label: string }[] =
  [
    { value: 'en-us', label: 'English: USA' },
    { value: 'en-gb', label: 'English: UK' },
  ];

/** A dictionary, as nspell reads one: what is right, and what a wrong word might be. */
export type Spelling = {
  correct(word: string): boolean;
  suggest(word: string): string[];
};

type NSpell = (dictionary: { aff: string; dic: string }) => Spelling;

const languageOf = (value: unknown): SpellingLanguage =>
  typeof value === 'string' && value in DICTIONARIES
    ? (value as SpellingLanguage)
    : 'en-us';

async function read(file: DictionaryFile): Promise<string> {
  const response = await fetch(file.url);
  if (!response.ok) throw new Error(`${file.url}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if ((await sha256(bytes)) !== file.sha256) {
    throw new Error(`${file.url} is not the file it should be.`);
  }
  return new TextDecoder().decode(bytes);
}

const loaded = new Map<SpellingLanguage, Promise<Spelling>>();

/** A language's dictionary, loaded once on this thread; a failure is tried again next time. */
export function loadSpelling(language: unknown): Promise<Spelling> {
  const lang = languageOf(language);
  let ready = loaded.get(lang);
  if (!ready) {
    const files = DICTIONARIES[lang];
    ready = Promise.all([
      importCode<{ default?: NSpell }>(NSPELL_URL),
      read(files.aff),
      read(files.dic),
    ]).then(([module, aff, dic]) => {
      const nspell = (module.default ?? module) as NSpell;
      return nspell({ aff, dic });
    });
    ready.catch(() => loaded.delete(lang));
    loaded.set(lang, ready);
  }
  return ready;
}
