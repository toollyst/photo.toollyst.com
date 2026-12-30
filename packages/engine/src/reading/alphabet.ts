/*
 * The letters the Korean reading model tells apart (PP-OCRv5's Korean
 * recognizer, its `character_dict`), in its own order: Hangul, Latin,
 * numbers, signs. What is written `a\u{e000}b` is all from a to b.
 */

const TO = '\u{e000}';
const LETTERS =
  '\u{1100}\u{e000}\u{1159}\u{1161}\u{e000}\u{11a2}\u{11a8}\u{e000}\u{11f9}ㄱ\u{e000}ㆎ가\u{e000}힣!\u{e000}?A\u{e000}[]_\u{e000}z©‥{}\u{5c}|@^~÷∕∙⋅·±∓∩∪□←↔⇒⇐⇔∀∃∄∴∵∝∞⊥∟\u{e000}∢′″∥⊾⊿∂∫\u{e000}∰∑∏√∛∜∱∲∳∶∷∼®℉Ω℧Å⌀ℏ⅀⍺⍵¢€£¥₿Ⅰ\u{e000}Ⅻⅰ\u{e000}ⅻ➀\u{e000}➓❶\u{e000}❿①\u{e000}⑩●▶𝑢︽–﹥𝜓•∋ƒ०⬆Ạ◀\u{f8ff}▫︾À\u{e000}ÖØ\u{e000}Þà\u{e000}öø\u{e000}ÿ¡¤¦§¨ª«¬¯°²\u{e000}¶¸\u{e000}¿×‐‑‒—\u{e000}‡‣․…‧‰‴\u{e000}‾₤₡₹−∖∗≈≠≡≤≥⊂⊃↑→↓↕™Ω℮∆✓✗✘▪◼✔✕☑☒№₽₴ΑαΒβΓγΔδΕεΖζΗηΘθΙιΚκΛλΜμΝνΞξΟοΠπΡρΣσςΤτΥυΦφΧχΨψω ';

export const KOREAN_LETTERS: readonly string[] = [...LETTERS].flatMap(
  (letter, i, all) => {
    if (letter === TO) return [];
    if (all[i - 1] !== TO) return [letter];
    const from = (all[i - 2].codePointAt(0) ?? 0) + 1;
    const to = letter.codePointAt(0) ?? 0;
    return Array.from({ length: to - from + 1 }, (_, n) =>
      String.fromCodePoint(from + n),
    );
  },
);
