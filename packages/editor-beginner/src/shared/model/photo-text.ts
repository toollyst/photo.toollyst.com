import {
  editStepProps,
  type LineApart,
  valuesInFont,
  wordsReadOf,
} from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import {
  ensureFont,
  type FontMatch,
  type FormValues,
  type Size,
  type WordLine,
} from '@photo/engine';
import { create } from 'zustand';

import { putFont } from './letters';
import { wordsOf } from './typing';

/*
 * The texts made of the photo's own lines (`features/photo-text`), and what
 * is known of each: the fonts most like its line, which the text's values
 * offer, and what was filled where it was.
 */

/** The tool that makes texts of the photo's own lines. */
export const PHOTO_TEXT = 'photo-text';

export type MadeText = {
  photoId: string;
  line: WordLine;
  apart: LineApart;
  /** The fills where the lines made with it were. */
  fillIds: readonly string[];
};

/** By the text's own id. */
export const useMadeTexts = create<Readonly<Record<string, MadeText>>>(
  () => ({}),
);

const madeIn = (photoId: string) =>
  Object.entries(useMadeTexts.getState()).filter(
    ([, made]) => made.photoId === photoId,
  );

/** What the photo's lines are read of, but for what the lines made texts left. */
export function linesUnder(photo: Photo) {
  const own = new Set(madeIn(photo.id).flatMap(([, { fillIds }]) => fillIds));
  return wordsReadOf(photo).filter(({ id }) => !own.has(id));
}

/** The lines that are texts now, or whose place is still filled. */
export function takenLines(
  photo: Pick<Photo, 'id' | 'steps'>,
  made: Readonly<Record<string, MadeText>>,
): ReadonlySet<WordLine> {
  const there = new Set(photo.steps.map(({ id }) => id));
  return new Set(
    Object.entries(made)
      .filter(
        ([textId, { photoId, fillIds }]) =>
          photoId === photo.id &&
          (there.has(textId) || fillIds.some((id) => there.has(id))),
      )
      .map(([, { line }]) => line),
  );
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Whether a text is still set as its line was, in a font: another font fits the same place then. */
const isAsMade = (
  values: FormValues,
  { apart }: MadeText,
  words: string,
  frame: Size,
) =>
  words === apart.line.text &&
  apart.fonts.some((font) =>
    Object.entries(valuesInFont(apart, font, frame)).every(([key, value]) =>
      same(values[key], value),
    ),
  );

/** The last font asked for: those before it that load later are not put. */
let asked = 0;

/** Sets a text made of a line in another font like it: over the line still, unless a hand changed it. */
export async function putLikeFont(
  photoId: string,
  stepId: string,
  font: FontMatch,
  frame: Size,
) {
  const made = useMadeTexts.getState()[stepId];
  const step = usePhotoStore
    .getState()
    .photos[photoId]?.steps.find(({ id }) => id === stepId);
  if (!made || !step) return;
  if (isAsMade(step.values, made, wordsOf(step), frame)) {
    const mine = ++asked;
    await ensureFont(font.font, font.weight, wordsOf(step), font.italic);
    if (mine !== asked) return;
    const values = valuesInFont(made.apart, font, frame);
    usePhotoStore.getState().edit(photoId, (now) => {
      const edit = editStepProps(
        now,
        stepId,
        Object.entries(values).map(([key, value]) => [`layer.${key}`, value]),
      );
      return (
        edit && {
          ...edit,
          label: 'Character settings',
          key: `like-font:${stepId}`,
        }
      );
    });
    return;
  }
  await putFont(photoId, stepId, {
    font: font.font,
    weight: font.weight,
    italic: font.italic,
    variations: null,
  });
}
