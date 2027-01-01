import {
  changeCase,
  changeDigits,
  type Digits,
  fontsInText,
  replaceFont,
  type SmartPunctuation,
  type SomeLetters,
  smartPunctuation,
  type TextCase,
  type UsedFont,
} from '@photo/doc';

import { layerFrame, usePhotoStore } from '../../../entities/photo';

/*
 * Illustrator's Type menu on a photo's words: Change Case, Smart
 * Punctuation and Find Font, on every unlocked text layer or some. Each is
 * one undo, the letters as big as they were.
 */

/** How many layers an edit changed; 0 for none. */
const counted = (made: unknown) => (typeof made === 'number' ? made : 0);

/** Change Case on a photo's text (or only `stepIds`, or `range` of their letters): how many layers changed. */
export const changeTextCase = (
  photoId: string,
  to: TextCase,
  stepIds?: string[],
  range?: SomeLetters['range'],
): number =>
  counted(
    usePhotoStore
      .getState()
      .edit(photoId, (photo) =>
        changeCase(photo, to, stepIds, { range, frame: layerFrame(photo) }),
      ),
  );

/** Digits of a photo's text (or only `stepIds`, or `range` of their letters) in another writing's: how many layers changed. */
export const changeTextDigits = (
  photoId: string,
  to: Digits,
  stepIds?: string[],
  range?: SomeLetters['range'],
): number =>
  counted(
    usePhotoStore
      .getState()
      .edit(photoId, (photo) =>
        changeDigits(photo, to, stepIds, { range, frame: layerFrame(photo) }),
      ),
  );

/** Smart Punctuation on a photo's text (or only `stepIds`, or `range` of their letters): how many layers changed. */
export const punctuateText = (
  photoId: string,
  options: SmartPunctuation = {},
  stepIds?: string[],
  range?: SomeLetters['range'],
): number =>
  counted(
    usePhotoStore.getState().edit(photoId, (photo) =>
      smartPunctuation(photo, options, stepIds, {
        range,
        frame: layerFrame(photo),
      }),
    ),
  );

/** The fonts a photo's text is set in, most used first. */
export function fontsInPhoto(photoId: string): UsedFont[] {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo ? fontsInText(photo) : [];
}

/** Find Font's Change All: text in `from` set in `to` (or only in `stepIds`): how many layers changed. */
export const replaceFontIn = (
  photoId: string,
  from: string,
  to: string,
  stepIds?: string[],
): number =>
  counted(
    usePhotoStore
      .getState()
      .edit(photoId, (photo) =>
        replaceFont(photo, from, to, stepIds, layerFrame(photo)),
      ),
  );
