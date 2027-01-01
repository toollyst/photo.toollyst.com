import { hexOfRgb, linearOfOklab, rgbOfLab } from '../core/color/color-space';
import { NAMED_COLORS } from '../svg/import/style';
import type { SwatchEntry } from './swatches';

/*
 * The colors a web file says: a style sheet's (CSS, SCSS, Less), a page's,
 * an SVG's, or a list of them pasted. Each once, by the name it is given (a
 * custom property's, a variable's), else by its number. What only looks
 * like one (an id, a link's place, a word of a font's name) is none. Pure.
 */

const byte = (v: number) => Math.min(255, Math.max(0, v * 255));
/** Linear light as it is written, 0–1. */
const coded = (c: number) =>
  c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
const linear = (c: number) =>
  c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

/** Hue in degrees, the others 0–1, as sRGB 0–1. */
function hsl(h: number, s: number, l: number): number[] {
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => {
    const k = (((n + h / 30) % 12) + 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  });
}

/** A number of a color: `%` of `whole`; a turn's in degrees; `none` is none. */
function numberOf(word: string, whole = 1): number {
  if (word === 'none') return 0;
  const found =
    /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%|deg|rad|grad|turn)?$/i.exec(
      word,
    );
  if (!found) return Number.NaN;
  const value = Number(found[1]);
  switch (found[2]?.toLowerCase()) {
    case '%':
      return (value / 100) * whole;
    case 'rad':
      return (value * 180) / Math.PI;
    case 'grad':
      return value * 0.9;
    case 'turn':
      return value * 360;
    default:
      return value;
  }
}

const P3_TO_SRGB = [
  [1.2249401763, -0.2249401763, 0],
  [-0.0420569547, 1.0420569547, 0],
  [-0.0196375546, -0.0786360456, 1.0982736001],
];

const polar = (c: number, h: number) => [
  c * Math.cos((h * Math.PI) / 180),
  c * Math.sin((h * Math.PI) / 180),
];
const oklab = (l: number, a: number, b: number) => {
  const out = [0, 0, 0];
  linearOfOklab(l, a, b, out);
  return out.map((c) => byte(coded(Math.max(0, c))));
};

/** A color written as a function, as 0–255; null when it isn't one that can be told. */
function functionOf(name: string, inside: string): number[] | null {
  const [main, alpha] = inside.trim().split('/');
  const words = main
    .trim()
    .toLowerCase()
    .split(/[\s,]+/);
  const space = name === 'color' ? words.shift() : null;
  const opaque = numberOf((alpha ?? words[3] ?? '1').trim());
  if (words.length < 3 || opaque === 0) return null;
  const n = (i: number, whole = 1) => numberOf(words[i], whole);
  const share = (i: number) =>
    words[i].endsWith('%') ? numberOf(words[i]) : numberOf(words[i]) / 100;
  let rgb: number[] | null = null;
  if (name === 'rgb' || name === 'rgba')
    rgb = [n(0, 255), n(1, 255), n(2, 255)];
  else if (name === 'hsl' || name === 'hsla') {
    rgb = hsl(n(0), share(1), share(2)).map(byte);
  } else if (name === 'hsb' || name === 'hsba' || name === 'hsv') {
    const [s, v] = [share(1), share(2)];
    const l = v * (1 - s / 2);
    const own = l === 0 || l === 1 ? 0 : (v - l) / Math.min(l, 1 - l);
    rgb = hsl(n(0), own, l).map(byte);
  } else if (name === 'hwb') {
    const [w, k] = [share(1), share(2)];
    rgb = hsl(n(0), 1, 0.5).map((c) =>
      byte(w + k >= 1 ? w / (w + k) : c * (1 - w - k) + w),
    );
  } else if (name === 'lab') rgb = rgbOfLab(n(0, 100), n(1, 125), n(2, 125));
  else if (name === 'lch') {
    const [a, b] = polar(n(1, 150), n(2));
    rgb = rgbOfLab(n(0, 100), a, b);
  } else if (name === 'oklab') rgb = oklab(n(0), n(1, 0.4), n(2, 0.4));
  else if (name === 'oklch') {
    const [a, b] = polar(n(1, 0.4), n(2));
    rgb = oklab(n(0), a, b);
  } else if (name === 'color') {
    const said = [n(0), n(1), n(2)];
    if (space === 'srgb') rgb = said.map(byte);
    else if (space === 'srgb-linear') {
      rgb = said.map((c) => byte(coded(Math.max(0, c))));
    } else if (space === 'display-p3') {
      const light = said.map(linear);
      rgb = P3_TO_SRGB.map((row) =>
        byte(
          coded(
            Math.max(
              0,
              row.reduce((sum, k, i) => sum + k * light[i], 0),
            ),
          ),
        ),
      );
    }
  }
  return rgb?.every(Number.isFinite) ? rgb : null;
}

/** `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`; null for any other, or a clear one. */
function hexOf(digits: string): string | null {
  const long =
    digits.length < 5 ? [...digits].map((d) => d + d).join('') : digits;
  if (![6, 8].includes(long.length)) return null;
  return long.length === 8 && long.endsWith('00')
    ? null
    : `#${long.slice(0, 6).toLowerCase()}`;
}

const COLOR =
  /#([0-9a-f]{3,8})\b|\b(rgba?|hsla?|hsba?|hsv|hwb|lab|lch|oklab|oklch|color)\(([^()]*)\)|([a-z]+)/gi;

/** The colors in a value; `words`: a name is one too. */
function colorsIn(value: string, words: boolean): string[] {
  const plain = value.replace(/url\([^)]*\)|"[^"]*"|'[^']*'/gi, ' ');
  const found: string[] = [];
  for (const [whole, hex, name, inside, word] of plain.matchAll(COLOR)) {
    if (hex) {
      const color = hexOf(hex);
      if (color) found.push(color);
    } else if (name) {
      const rgb = functionOf(name.toLowerCase(), inside);
      if (rgb) found.push(hexOfRgb(rgb));
    } else if (words && word) {
      const named = NAMED_COLORS[whole.toLowerCase()];
      if (named) found.push(`#${named}`);
    }
  }
  return found;
}

/** What is set to a color by its name; the name of a variable isn't one. */
const TAKES_COLOR =
  /color|background|border|outline|fill|stroke|shadow|image|rule|decoration|emphasis|^text$|^v?link$|^alink$/i;
const VARIABLE = /^(?:--|\$|@)(?=[\w-])/;
/** Three numbers alone, as a theme says hue, saturation and lightness. */
const BARE_HSL = /^(-?[\d.]+)(?:deg)?\s+([\d.]+%)\s+([\d.]+%)$/;

type Said = { name: string | null; color: string };

function declared(property: string, value: string): Said[] {
  const variable = VARIABLE.test(property);
  const name = variable ? property.replace(VARIABLE, '') : null;
  const said = value.replace(/!\w+/g, '').trim();
  const bare = variable && BARE_HSL.exec(said);
  if (bare) {
    const rgb = functionOf('hsl', bare.slice(1).join(' '));
    return rgb ? [{ name, color: hexOfRgb(rgb) }] : [];
  }
  const words = variable ? /^[a-z]+$/i.test(said) : TAKES_COLOR.test(property);
  const colors = colorsIn(said, words);
  // A variable of many colors names none of them.
  const one = variable && colors.length === 1;
  return colors.map((color) => ({ name: one ? name : null, color }));
}

/** The colors a style sheet sets, and a `style` attribute. */
function ofSheet(css: string): Said[] {
  const text = css
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, '');
  const all: Said[] = [];
  for (const [, property, value] of text.matchAll(
    /((?:--|\$|@)?[a-z][\w-]*)\s*:\s*((?:"[^"]*"|'[^']*'|\([^)]*\)|[^;{}"'])+)(?=[;}]|$)/gi,
  )) {
    all.push(...declared(property, value));
  }
  return all;
}

/** The colors a page or an SVG sets: in its sheets, its `style`s and the attributes that take one. */
function ofPage(markup: string): Said[] {
  const all: Said[] = [];
  const text = markup
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_, css: string) => {
      all.push(...ofSheet(css.replace(/<!\[CDATA\[|\]\]>/g, ' ')));
      return ' ';
    });
  for (const [tag] of text.matchAll(/<[a-z][^<>]*>/gi)) {
    for (const [, property, double, single] of tag.matchAll(
      /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
    )) {
      const value = double ?? single ?? '';
      if (property.toLowerCase() === 'style') all.push(...ofSheet(value));
      else if (TAKES_COLOR.test(property) || property === 'content') {
        all.push(
          ...colorsIn(value, property !== 'content').map((color) => ({
            name: null,
            color,
          })),
        );
      }
    }
  }
  return all;
}

/** What parts a list: lines, commas and semicolons, not those inside a color's own brackets. */
const LISTED = /[\n\r,;](?![^()\n]*\))/;

/** The colors one line of a list says; a color alone with words is by those words' name. */
function ofLine(line: string): Said[] {
  const said = line.replace(/^[\s•*–-]+|[\s:]+$/g, '');
  const colors = colorsIn(said, /^[a-z]+$/i.test(said));
  const [, before] = /^([^#()]*?)[\s:=–-]*(?:#|\b[a-z]+\()/i.exec(said) ?? [];
  const name = colors.length === 1 && before?.trim() ? before.trim() : null;
  return colors.map((color) => ({ name, color }));
}

/** A sheet has blocks, or sets a variable or something known: a list of names and colors doesn't. */
const SHEET =
  /\{|(?:^|[\s;])(?:--|\$|@)[\w-]+\s*:|(?:color|background|fill|stroke|border)\s*:/i;

const isPage = (text: string) =>
  /<(?:!doctype|\?xml|[a-z][\w:-]*[\s/>])/i.test(text);

/** The colors a file or a pasted text says, in the order they come, each once. */
export function writtenColors(text: string): SwatchEntry[] {
  let said = isPage(text)
    ? ofPage(text)
    : SHEET.test(text)
      ? ofSheet(text)
      : [];
  if (!said.length) {
    said = text.split(LISTED).flatMap(ofLine);
  }
  const once = new Map<string, string | null>();
  for (const { name, color } of said) {
    if (!once.has(color) || (name && !once.get(color))) once.set(color, name);
  }
  return [...once].map(([color, name]) => ({
    name: name ?? color.toUpperCase(),
    color,
    global: false,
  }));
}
