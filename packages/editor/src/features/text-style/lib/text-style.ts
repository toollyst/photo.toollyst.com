import {
  applyTextStyle,
  defineTextStyle,
  editText,
  removeTextStyle,
  type StyleChange,
  styleParagraphs,
  styleText,
  type TextStyleKind,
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

/*
 * Photoshop's Character and Paragraph Styles: settings kept by name in the
 * photo's document, which the letters or paragraphs they are put on follow.
 */

/** A named style made (no `id`) or redefined; its id. */
export function saveTextStyle(
  photoId: string,
  kind: TextStyleKind,
  given: { id?: string; name?: string; style: Record<string, unknown> },
): string | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => defineTextStyle(photo, kind, given)) ?? null
  );
}

/** A named style taken away, its letters keeping their look. */
export function deleteTextStyle(
  photoId: string,
  kind: TextStyleKind,
  id: string,
): boolean {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => removeTextStyle(photo, kind, id)) === true
  );
}

/**
 * A named style on letter ranges (character) or paragraphs (paragraph) of
 * a text; `clear` drops settings set there by hand (Clear Override).
 */
export function putTextStyle(
  photoId: string,
  stepId: string,
  kind: TextStyleKind,
  id: string,
  at: { ranges?: Range[]; paragraphs?: number[] },
  clear = false,
): boolean {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) =>
        applyTextStyle(photo, stepId, kind, id, at, clear),
      ) === true
  );
}
