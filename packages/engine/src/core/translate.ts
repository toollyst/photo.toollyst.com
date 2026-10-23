// A leaf, exported on its own (`@photo/engine/translate`) for pages that say
// texts but draw nothing (the site): it imports nothing.

/** Values put into a text's `{name}` places. */
export type TextVars = Readonly<Record<string, string | number>>;

/**
 * Says a text in the reader's language. The engine and its tools write
 * English and know no language: whoever shows a text hands in the reader's
 * `Translate`, and `plainText` when the reader is a program.
 *
 * `context` tells apart one English word with two meanings ("Black" the
 * color, "Black" the font weight): a language may say it differently there,
 * and English never looks at it.
 */
export type Translate = (
  text: string,
  vars?: TextVars,
  context?: string,
) => string;

/** Fills `{name}` places: "{count} more" with `{ count: 3 }` is "3 more". */
export const fillText = (text: string, vars?: TextVars): string =>
  vars
    ? text.replace(/\{(\w+)\}/g, (place, name: string) =>
        name in vars ? String(vars[name]) : place,
      )
    : text;

/** The text as written, in English. */
export const plainText: Translate = (text, vars) => fillText(text, vars);
