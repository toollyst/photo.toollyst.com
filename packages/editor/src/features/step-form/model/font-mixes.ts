import { fontMixText, parseFontMix } from '@photo/engine';
import { create } from 'zustand';

import { settings } from '../../../shared/platform';

/*
 * Fonts mixed into one, kept by a name on this device and picked as a font
 * is (Illustrator's Composite Fonts): the person's own, and a few pairs to
 * start from, whose sizes are matched as they are put on.
 */

export type NamedMix = {
  name: string;
  font: string;
  weight?: number;
  /** As `parseFontMix` reads it. */
  mix: string;
  /** One to start from: its sizes are still to be matched. */
  start?: true;
};

/** How a mix is named among the fonts: no font's value starts so. */
export const MIX_FONT = 'x:';

const pair = (korean: string, latin: string): NamedMix => ({
  name: `${korean} + ${latin}`,
  font: `g:${korean}`,
  mix: `latin "g:${latin}"`,
  start: true,
});

export const START_MIXES: readonly NamedMix[] = [
  pair('Noto Sans KR', 'Inter'),
  pair('Nanum Gothic', 'Montserrat'),
  pair('Gowun Dodum', 'Lato'),
  pair('Nanum Myeongjo', 'EB Garamond'),
  pair('Noto Serif KR', 'Playfair Display'),
  pair('Black Han Sans', 'Bebas Neue'),
];

const KEY = 'toollyst:font-mixes';

export const useFontMixes = create<{ mixes: readonly NamedMix[] }>(() => ({
  mixes: [],
}));

/** What is kept, read anew: another window may have changed it. */
export function readFontMixes(): readonly NamedMix[] {
  let kept: unknown;
  try {
    kept = JSON.parse(settings().get(KEY) ?? '[]');
  } catch {
    kept = [];
  }
  const mixes = (Array.isArray(kept) ? kept : []).flatMap(
    (each): NamedMix[] => {
      if (!each || typeof each !== 'object') return [];
      const { name, font, weight, mix } = each as Record<string, unknown>;
      const text = fontMixText(parseFontMix(mix));
      if (
        typeof name !== 'string' ||
        !name ||
        typeof font !== 'string' ||
        !text
      )
        return [];
      return [
        {
          name,
          font,
          mix: text,
          ...(typeof weight === 'number' ? { weight } : {}),
        },
      ];
    },
  );
  useFontMixes.setState({ mixes });
  return mixes;
}

const keep = (mixes: readonly NamedMix[]) => {
  useFontMixes.setState({ mixes });
  try {
    settings().set(KEY, JSON.stringify(mixes));
  } catch {
    // Kept for this visit only.
  }
};

/** Keeps a mix by its name, in place of one named so. */
export function keepFontMix(made: NamedMix) {
  const name = made.name.trim();
  if (!name) return;
  keep([
    { ...made, name },
    ...readFontMixes().filter((each) => each.name !== name),
  ]);
}

export const dropFontMix = (name: string) =>
  keep(readFontMixes().filter((each) => each.name !== name));

/** The mix a value picked among the fonts names; null for a font. */
export const pickedMix = (value: string): NamedMix | null =>
  value.startsWith(MIX_FONT)
    ? ([...readFontMixes(), ...START_MIXES].find(
        ({ name }) => name === value.slice(MIX_FONT.length),
      ) ?? null)
    : null;
