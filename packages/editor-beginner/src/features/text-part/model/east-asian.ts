import type { Step } from '@photo/doc';
import { blankOf, isHangul, meetsLatin } from '@photo/engine';

import { wordsOf } from '../../../shared/model/tools/typing';

/** The settings of Korean, Japanese and Chinese a text has something for. */
export type EastAsianSetting = 'breaks' | 'latinGap' | 'wideMarks';

/**
 * Which of them do something here: line breaks where Hangul wraps in a box,
 * the room beside Latin where the two touch, widths where a mark has a blank
 * half; none along a line, whose letters each stand on their own.
 */
export function eastAsianIn(step: Step): EastAsianSetting[] {
  const { values } = step;
  const alongLine = Array.isArray(values.path) && values.path.length > 0;
  if (values.repeat === true || alongLine) return [];
  const letters = Array.from(wordsOf(step));
  const found: EastAsianSetting[] = [];
  if (
    values.position === 'free' &&
    values.fit === 'wrap' &&
    letters.some(isHangul)
  ) {
    found.push('breaks');
  }
  if (letters.some((letter, i) => i > 0 && meetsLatin(letters[i - 1], letter)))
    found.push('latinGap');
  if (letters.some((letter) => blankOf(letter))) found.push('wideMarks');
  return found;
}
