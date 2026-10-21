import {
  changeCase,
  fontsInText,
  replaceFont,
  type SmartPunctuation,
  smartPunctuation,
  type TextCase,
  type UsedFont,
} from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';

/*
 * Illustrator's Type menu on a photo's words: Change Case, Smart
 * Punctuation and Find Font, on every unlocked text layer or some. Each is
 * one undo; no screen yet.
 */

/** How many layers an edit changed; 0 for none. */
const counted = (made: unknown) => (typeof made === 'number' ? made : 0);

/** Change Case on a photo's text (or only `stepIds`): how many layers changed. */
export const changeTextCase = (
  photoId: string,
  to: TextCase,
  stepIds?: string[],
): number =>
  counted(
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => changeCase(photo, to, stepIds)),
  );

/** Smart Punctuation on a photo's text (or only `stepIds`): how many layers changed. */
export const punctuateText = (
  photoId: string,
  options: SmartPunctuation = {},
  stepIds?: string[],
): number =>
  counted(
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => smartPunctuation(photo, options, stepIds)),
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
      .edit(photoId, (photo) => replaceFont(photo, from, to, stepIds)),
  );
