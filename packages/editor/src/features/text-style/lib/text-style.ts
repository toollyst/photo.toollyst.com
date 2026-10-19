import {
  editText,
  type StyleChange,
  styleParagraphs,
  styleText,
} from '@photo/doc';
import type { CharacterStyle, ParagraphStyle } from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';

/*
 * Photoshop's Character and Paragraph panels on the letters a person has
 * selected in a text, and typing in it: each one undo. Whether anything
 * changed comes back.
 */

type Range = { start: number; end: number };

/** Character settings on letter ranges of a text (all of it when none); null takes one away. */
export function styleTextRange(
  photoId: string,
  stepId: string,
  ranges: Range[],
  style: StyleChange<CharacterStyle>,
): boolean {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => styleText(photo, stepId, ranges, style)) ===
    true
  );
}

/** Paragraph settings on paragraphs of a text, by number (all when none). */
export function styleTextParagraphs(
  photoId: string,
  stepId: string,
  paragraphs: number[],
  style: StyleChange<ParagraphStyle>,
): boolean {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) =>
        styleParagraphs(photo, stepId, paragraphs, style),
      ) === true
  );
}

/** Letters [start, end) of a text replaced by `text`, its styles moving with its letters. */
export function typeInText(
  photoId: string,
  stepId: string,
  range: Range,
  text: string,
): boolean {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) =>
        editText(photo, stepId, range.start, range.end, text),
      ) === true
  );
}
