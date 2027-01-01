import { msg } from '@photo/editor';

/*
 * The letters of a font by kind, and those with nothing to see or a name to
 * be known by.
 */

const IS: Readonly<Record<string, RegExp>> = {
  arrows: /[\u2190-\u21ff\u27f0-\u27ff\u2900-\u297f\u2b00-\u2b11]/,
  money: /\p{Sc}/u,
  numbers: /\p{N}/u,
  marks: /\p{P}/u,
  math: /\p{Sm}|[\u2200-\u22ff]/u,
  korean: /\p{Script=Hangul}/u,
  hanja: /\p{Script=Han}/u,
  latin: /\p{Script=Latin}/u,
  symbols: /\p{S}/u,
};

export const LETTER_KINDS = [
  { id: 'all', name: msg('All letters') },
  { id: 'latin', name: msg('Latin letters') },
  { id: 'korean', name: msg('Korean letters') },
  { id: 'hanja', name: msg('Chinese characters') },
  { id: 'numbers', name: msg('Numbers') },
  { id: 'marks', name: msg('Punctuation') },
  { id: 'symbols', name: msg('Symbols') },
  { id: 'arrows', name: msg('Arrows') },
  { id: 'math', name: msg('Math') },
  { id: 'money', name: msg('Currency') },
] as const;
export type LetterKind = (typeof LETTER_KINDS)[number]['id'];

export const ofKind = (letters: readonly string[], kind: LetterKind) =>
  kind === 'all' ? letters : letters.filter((each) => IS[kind].test(each));

/** What is offered where a font can't be read: letters most fonts draw. */
export const COMMON = Array.from(
  '–—…•·‘’“”‹›«»¡¿§¶†‡©®™°′″№ªº¹²³⁴½¼¾⅓⅔×÷±−=≠≈≤≥∞√∑∏∫∂µπΩ∆◊←↑→↓↔↕⇐⇒⇔$€£¥₩¢₹₽₿★☆♥♡♦♣♠●○■□▲△▼▽◆◇✓✗☎☀☁☂♪♫①②③④⑤⑥⑦⑧⑨⑩ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØŒÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøœùúûüýþÿ',
);

/** Letters known by their names: what each is, and how it shows among the hidden ones. */
export const NAMED: readonly { letter: string; name: string }[] = [
  { letter: '\u00a0', name: msg('No-break space') },
  { letter: '\u2003', name: msg('Em space') },
  { letter: '\u2002', name: msg('En space') },
  { letter: '\u2009', name: msg('Thin space') },
  { letter: '\u200a', name: msg('Hair space') },
  { letter: '\u2007', name: msg('Space as wide as a digit') },
  { letter: '\u2028', name: msg('New line, same paragraph') },
  { letter: '\u00ad', name: msg('Hyphen only at a line’s end') },
  { letter: '\u2011', name: msg('No-break hyphen') },
  { letter: '\u200b', name: msg('A line may break here') },
  { letter: '\u200d', name: msg('Joins the letters beside it') },
  { letter: '\u200c', name: msg('Keeps them from joining') },
  { letter: '\u200e', name: msg('Left-to-right mark') },
  { letter: '\u200f', name: msg('Right-to-left mark') },
];
