import type { Step } from '@photo/doc';
import type { pickedMix } from '@photo/editor';
import {
  ensureFont,
  type FontMix,
  fontMixText,
  letterHeight,
  type MixKind,
  type MixPart,
  parseFontMix,
} from '@photo/engine';

import { putFont } from '../../../shared/model/tools/letters';

/*
 * Fonts mixed into a text's: put on it, and made as tall as the letters of
 * their kind in its own font.
 */

/** The letter each kind is measured by; the others have none of their own to be matched to. */
const MEASURED: Partial<Record<MixKind, string>> = {
  latin: 'H',
  digits: '0',
  marks: 'H',
};
export const canMatch = (kind: MixKind) => kind in MEASURED;

/**
 * A part as tall as its letters in the text's own font: a Korean font's
 * own Latin stands as its maker drew it beside the Hangul.
 */
export async function matched(
  base: { font: string; weight: number },
  kind: MixKind,
  part: MixPart,
): Promise<MixPart> {
  const letter = MEASURED[kind];
  if (!letter) return part;
  const weight = part.weight ?? base.weight;
  await Promise.all([
    ensureFont(base.font, base.weight, letter),
    ensureFont(part.font, weight, letter),
  ]);
  const own = letterHeight(base.font, base.weight, letter);
  const its = letterHeight(part.font, weight, letter);
  return own && its
    ? { ...part, size: Math.round((own / its) * 1000) / 10 }
    : part;
}

/** Puts mixed fonts on letters, those to start from with their sizes matched. */
export async function putMix(
  photoId: string,
  step: Step,
  made: NonNullable<ReturnType<typeof pickedMix>>,
) {
  const base = {
    font: made.font,
    weight: made.weight ?? Number(step.values.weight ?? 700),
  };
  let mix: FontMix = parseFontMix(made.mix);
  if (made.start) {
    mix = Object.fromEntries(
      await Promise.all(
        Object.entries(mix).map(async ([kind, part]) => [
          kind,
          await matched(base, kind as MixKind, part),
        ]),
      ),
    );
  }
  await putFont(photoId, step.id, {
    font: made.font,
    mix: fontMixText(mix),
    variations: null,
    ...(made.weight === undefined ? {} : { weight: made.weight }),
  });
}
