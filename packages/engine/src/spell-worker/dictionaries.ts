/*
 * The dictionaries text is checked against (Photoshop's and Illustrator's
 * Check Spelling, and Korean, which they have none for): Hunspell's, as
 * wooorm's packages keep them, on jsDelivr at fixed versions, each file with
 * its SHA-256. Each has a license of its own (docs/build/05-release.md);
 * none is in the app, the person's device asks for the ones it needs.
 */

type Dictionary = {
  label: string;
  /** Where its index.aff and index.dic are. */
  from: string;
  aff: string;
  dic: string;
};

const DICTIONARIES = {
  'en-us': {
    label: 'English: USA',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-en@4.0.0/',
    aff: '8ae1f19d4840d957728ad90555d5a8dff6cc5c046279c95ff0c00fc0a0136c7b',
    dic: 'f0b1a234bd178bdd01875b2a392a9647f888b8fe879f79c52aae62c2759b3647',
  },
  'en-gb': {
    label: 'English: UK',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-en-gb@3.0.0/',
    aff: '8ae1f19d4840d957728ad90555d5a8dff6cc5c046279c95ff0c00fc0a0136c7b',
    dic: '869fe17ba4ee4b5401c60a666ee2d6a3dcc237f460b7294435df1cc6a799aa57',
  },
  'en-ca': {
    label: 'English: Canada',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-en-ca@3.0.0/',
    aff: '8ae1f19d4840d957728ad90555d5a8dff6cc5c046279c95ff0c00fc0a0136c7b',
    dic: '53096689870246a78fa408b1e7a8c49bc140bd466a84a384cfb509445fff7173',
  },
  'en-au': {
    label: 'English: Australia',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-en-au@3.0.0/',
    aff: '8ae1f19d4840d957728ad90555d5a8dff6cc5c046279c95ff0c00fc0a0136c7b',
    dic: 'aa07c46571f306b79fc1bc534357ed357af15687381b26f891ba66e8a2caed89',
  },
  ko: {
    label: 'Korean',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-ko@2.0.0/',
    aff: '7b8930ce1357691591a3c38afc9cba787ec6dce0e30d0438bd156c4b4c94dbdf',
    dic: 'ea275b5fe256925a95f9192a173f7c3d3c2480fa748371c64b89d7e0cc531b1d',
  },
  bg: {
    label: 'Bulgarian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-bg@2.0.0/',
    aff: 'cb6bfc56d6b1e70c812061086d7ec5ad6aaf6d35acd927a035f1cee0188ea477',
    dic: '44408b1ee50301e8f9a133b0ec92565bb8be49818c444d91821876d447f58906',
  },
  ca: {
    label: 'Catalan',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-ca@3.0.0/',
    aff: 'bfc7d8412c9450ec63e00d13f2153191a11d04868b14d51cf6c50eace71efdb2',
    dic: 'e272aeff4b2d1a92b428a22b52c685292d04936e34dfe7786e27539175cbef2e',
  },
  hr: {
    label: 'Croatian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-hr@2.0.0/',
    aff: '230a7f0ca65159ecf8f3eea4afd79f7436415e83129b1d6b2424892074d8194d',
    dic: 'fb436f3a758cd4faf9ef4cd5c2e6e2a1e3abe535ee183095a2f59fd18dad0731',
  },
  cs: {
    label: 'Czech',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-cs@4.0.0/',
    aff: '175e02acb4786042a9c87e3cb6d3746e3a5b3079752118c2d4f0bb2c756ce72b',
    dic: 'bbc0a495671c29337279182799e171c173a21ae8968c89dd0fb7c713b40c7832',
  },
  da: {
    label: 'Danish',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-da@6.0.0/',
    aff: 'cb5ef704de0ab8575c883c97981d5d242260c7ebe47b28c15c205443aca15976',
    dic: '9a12345e1881c96f18cc460dbd062e47509571d5f2a2a9bf041da169856dc19e',
  },
  nl: {
    label: 'Dutch',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-nl@2.0.0/',
    aff: 'b430d9cf5f4170d9e5072397927e1402b34aa877d1f4c8fbc00dab6370d87312',
    dic: 'be192fdc36efd39dde0fb9a5a113143e0a906782e81ed68a74a710edced378d0',
  },
  et: {
    label: 'Estonian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-et@2.0.0/',
    aff: 'f568a1003d9d49d377e87e35a4b712a243b4490ef0647992c85169d46ed948e3',
    dic: '237ff31093ec03c7f992919b8e7c9a4d3df90cdef9859edab571ebff42c9f5e8',
  },
  fr: {
    label: 'French',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-fr@3.0.0/',
    aff: '05a735d34c912e4e381ff08ee7c747923ccf5cf9dca81d8467982fa1ca51c2b7',
    dic: '984e933237bc1224a48f42828233be9b03228260ef67aa8e2bdddcd03a26230d',
  },
  de: {
    label: 'German',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-de@3.0.0/',
    aff: '57fdd1b16aac2131003c91e0cf2a488becb970382a402a9ce089307301cb3ef0',
    dic: 'b5c781a0cf6f285fb6b9b8ab02fbea104b987104a1efdda8a835837e89e3ec77',
  },
  el: {
    label: 'Greek',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-el@4.0.0/',
    aff: '5d2e3580af6d3523ac4470335a4b05968e59dddc58e1a7f2b260c81342e80063',
    dic: 'f08daefb302600beb1b345e4fd77f4ecf6617aa080a72efe6ae7eec0ad5b2ac7',
  },
  hu: {
    label: 'Hungarian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-hu@3.0.0/',
    aff: '625a5fb8bf77cf1a4d73288883b8abeff4753f736579a35ec285088fb9098d2c',
    dic: 'b6bda85603bb293de53b6deed5043771b1a61958f76e09aa8058c26e563f63e1',
  },
  it: {
    label: 'Italian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-it@2.0.0/',
    aff: '5770cd3e16d494c045b4a9a4a9fcd7962577e642d0384a7129c020a12cdd2c79',
    dic: 'b1348fbdb6f441ea9dd7e33b2cfcb96ead39ccd5e48bf894972774cd5aa86abb',
  },
  lv: {
    label: 'Latvian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-lv@2.0.0/',
    aff: 'a11f646c6905d6c96f3218ada4a6cf84129c9e6169720ac1a17f1707940a2890',
    dic: 'bf7d054e28bc5e44df19410f3ed9d5fd8d6a4d8c051676650388c4e8d65c3148',
  },
  lt: {
    label: 'Lithuanian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-lt@2.0.0/',
    aff: '79c6f8304490d1c8b27ec93e509b2f635d9bb21d45a2d41c15162b18c8ff897c',
    dic: 'a751750b040623cf408cf1a3b6f6336141b55ac9519e54068dbeaa52eb395ccd',
  },
  nb: {
    label: 'Norwegian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-nb@3.0.0/',
    aff: '515a1e5f32ffa555d253c827830420dc5bb1d9a59ea9f720729acb0874c6a8c3',
    dic: 'e97fdf7f441b3c46e1d0761a8ad25fa1883d0977d70ea8cb04751cb1c47fa10e',
  },
  pl: {
    label: 'Polish',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-pl@2.0.0/',
    aff: 'de7b54a8fa37562d58b481cf3d87a63e3dcc2d74021f6403eb0e4f5df9ecc225',
    dic: '74b6155391025419967c26913541b55b36d58e80b1028037d4a0b8ddcb18d0b7',
  },
  'pt-br': {
    label: 'Portuguese: Brazil',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-pt@4.0.0/',
    aff: 'a9f3621b94eb4d6838474bf9982027758e77dcb248815f49409b1a4a477dbd27',
    dic: '32e2edd83541d58613bcc83ef731a79aadf85ed57e977a16c6b5f711a7a36cee',
  },
  'pt-pt': {
    label: 'Portuguese: Portugal',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-pt-pt@2.0.0/',
    aff: '975a209fcc892cb382fa5f34a28c391a39668661ce373ae071287809c5fcae24',
    dic: 'fcac21564163586df74ba88cde362bb75560548b35bcaa780558c8f97f43de04',
  },
  ro: {
    label: 'Romanian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-ro@3.0.0/',
    aff: '3ee127a667bdec829faee546ae32033e8f10f7c63117f9b572ef03ad9df2b76b',
    dic: 'c26a9356f598a0ae89e7be650f6bdd9ba70acce66b41d7ab14c0c68639b6ed33',
  },
  ru: {
    label: 'Russian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-ru@3.0.0/',
    aff: '38ce7d4af78e211e9bafe4bf7e3d6a2c420591136cb738ec6648f8fdf6524cd7',
    dic: 'f6047416a0204adbecf3a451b874ec8a97ee37e2cbc714466ef04d8dbcc0d6fc',
  },
  sk: {
    label: 'Slovak',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-sk@2.0.0/',
    aff: 'a79dc992b849aa2355db38eea9c4722239993639d77bc81c9c1aa79f213e723c',
    dic: 'b6cdb6fb512c44881cc91329aea0b179840f5f9a3e6cb024c2ab8547f96f5d94',
  },
  sl: {
    label: 'Slovenian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-sl@3.0.0/',
    aff: '511043a4f9c64a966599e3d53fa1f4e9a172a87de4a7a0c2cf327098a3a605d1',
    dic: '5bac615dbd301ddbefbdaafdae242a89e46605916d77958df22778e770a95b9e',
  },
  es: {
    label: 'Spanish',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-es@4.0.0/',
    aff: '892039d59db11d747061b81c3a92a52d48ba0e055b5835af1943cbd3c2fba85b',
    dic: '907f786a8ceb3456722b20ad91dd4dbe99c5c16e45015ea63155e36f26b06d2c',
  },
  sv: {
    label: 'Swedish',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-sv@4.0.0/',
    aff: 'ff8ddb979daa9f128e7489ece5edd666ada7af787933221543b7cecb2b3ed478',
    dic: '540ff8d0d9b05aae66dd919625d3a0bd25026d1e157027e6602e5dd11a07b645',
  },
  tr: {
    label: 'Turkish',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-tr@2.0.0/',
    aff: '6a390c79b054ad427cf9a6bf6de43463953cc1918e7f727e9dd4ebd4f9702f42',
    dic: 'dc1d8f7724f4aefd117274678de431e4ea1765f2e02e6983b6ca48cbf5a7fc7c',
  },
  uk: {
    label: 'Ukrainian',
    from: 'https://cdn.jsdelivr.net/npm/dictionary-uk@4.0.0/',
    aff: 'cd22837ffdbf96d57f3f7c5702f37f9069eb480cb3078668b32e1c69b0549fc1',
    dic: '38fc49e64b54f7154a045edfd6e51f47ed4cb1e33c013a0e6de942713a82e199',
  },
} satisfies Record<string, Dictionary>;

export type SpellingLanguage = keyof typeof DICTIONARIES;

export const dictionaryOf = (language: SpellingLanguage): Dictionary =>
  DICTIONARIES[language];

/** The languages text is checked in, as the hyphenation's are named. */
export const SPELLING_LANGUAGES = Object.entries(DICTIONARIES).map(
  ([value, { label }]) => ({ value: value as SpellingLanguage, label }),
);

/** Letters a language's words are written in; Latin ones when it isn't here. */
const SCRIPTS: Partial<Record<SpellingLanguage, RegExp>> = {
  ko: /\p{Script=Hangul}/u,
  bg: /\p{Script=Cyrillic}/u,
  ru: /\p{Script=Cyrillic}/u,
  uk: /\p{Script=Cyrillic}/u,
  el: /\p{Script=Greek}/u,
};
const LATIN = /\p{Script=Latin}/u;
/** What words are checked in when the language chosen isn't written so. */
const OTHERWISE = [
  [SCRIPTS.ko, 'ko'],
  [SCRIPTS.ru, 'ru'],
  [SCRIPTS.el, 'el'],
  [LATIN, 'en-us'],
] as const;

/**
 * The dictionary a word is looked up in: the language chosen where its
 * letters are written so, else the one its letters belong to; null for
 * letters no dictionary here has (Chinese characters, kana).
 */
export function spellingLanguageOf(
  word: string,
  chosen: SpellingLanguage,
): SpellingLanguage | null {
  if ((SCRIPTS[chosen] ?? LATIN).test(word)) return chosen;
  return OTHERWISE.find(([script]) => script?.test(word))?.[1] ?? null;
}

/** A language as it was kept or asked for; American English when it is none here. */
export const spellingLanguage = (value: unknown): SpellingLanguage =>
  typeof value === 'string' && Object.hasOwn(DICTIONARIES, value)
    ? (value as SpellingLanguage)
    : 'en-us';
