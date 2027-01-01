/*
 * The writing of a drawing as plain lines: its codes for signs, and a
 * long text's for fonts, heights and stacked fractions, read or left out.
 */

const SIGNS: Readonly<Record<string, string>> = {
  c: 'Ø',
  d: '°',
  p: '±',
  '%': '%',
  o: '',
  u: '',
};

const unicode = (text: string) =>
  text
    .replace(/\\U\+([0-9a-f]{4})/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/%%(\d{3})/g, (_, code) =>
      String.fromCharCode(Number.parseInt(code, 10)),
    )
    .replace(/%%([cdpou%])/gi, (_, sign) => SIGNS[sign.toLowerCase()] ?? '');

/** One line of writing (TEXT). */
export const plainLine = (text: string) => unicode(text);

/** A text of many lines (MTEXT). */
export function plainLines(text: string): string[] {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '{' || char === '}') continue;
    if (char === '^') {
      // ^J a new line, ^I a tab, ^ and a space the sign itself.
      const next = text[++i];
      out +=
        next === 'J' ? '\n' : next === 'I' ? '\t' : next === ' ' ? '^' : '';
      continue;
    }
    if (char !== '\\') {
      out += char;
      continue;
    }
    const code = text[++i];
    if (code === undefined) break;
    if (code === '\\' || code === '{' || code === '}') out += code;
    else if (code === 'P' || code === 'N') out += '\n';
    else if (code === '~') out += '\u00a0';
    else if (code === 'U' && text[i + 1] === '+') {
      out += `\\U+${text.slice(i + 2, i + 6)}`;
      i += 5;
    } else if ('LlOoKk'.includes(code)) continue;
    else {
      // \f…;, \H…;, \C…; and the like, and \S1/2; a fraction.
      const end = text.indexOf(';', i);
      if (end < 0) break;
      if (code === 'S') out += text.slice(i + 1, end).replace(/[#^]/, '/');
      i = end;
    }
  }
  return unicode(out).split('\n');
}

/** Lines broken where they are wider than `width`, as wide as letters mostly are. */
export function brokenAt(
  lines: readonly string[],
  width: number,
  letter: number,
): string[] {
  if (!(width > 0)) return [...lines];
  const most = Math.max(1, width / letter);
  return lines.flatMap((line) => {
    if (line.length <= most) return [line];
    const out: string[] = [];
    let now = '';
    for (const word of line.split(' ')) {
      if (now && now.length + 1 + word.length > most) {
        out.push(now);
        now = word;
      } else now = now ? `${now} ${word}` : word;
    }
    return [...out, now];
  });
}
