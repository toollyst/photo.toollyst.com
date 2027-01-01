import { fillWords, type SampleWords, type Step } from '@photo/doc';
import { layerFrame, usePhotoStore } from '@photo/editor';

import { getLayerSpec } from '@photo/engine';

import { noteLetter } from '../../../shared/model/letters-kept';
import { putWords } from '../../../shared/model/tools/letters';
import {
  focusTyping,
  pauseTyping,
  pickLetters,
  type,
  typingNow,
  wordsOf,
} from '../../../shared/model/tools/typing';

/** Puts a letter in a text: where it is typed in, or at its end. */
export function putLetter(photoId: string, stepId: string, letter: string) {
  const typing = typingNow();
  noteLetter(letter);
  if (typing?.photoId === photoId && typing.stepId === stepId) {
    const { start, end } = typing;
    pauseTyping();
    type({ start, end }, letter, start + Array.from(letter).length);
    focusTyping();
    return;
  }
  const step = usePhotoStore
    .getState()
    .photos[photoId]?.steps.find(({ id }) => id === stepId);
  if (step) putWords(photoId, stepId, wordsOf(step) + letter);
}

/** Fills a text with words that stand for its own: from the caret, or after what it says; all of one that says only what a new one does. */
export function putSample(photoId: string, step: Step, said: SampleWords) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  const typing = typingNow();
  const here = typing?.stepId === step.id ? typing : null;
  const length = Array.from(wordsOf(step)).length;
  const fresh = wordsOf(step) === getLayerSpec('text')?.props.text.default;
  const at = here ?? { start: fresh ? 0 : length, end: length };
  const frame = layerFrame(photo);
  if (here) pauseTyping();
  const filled = usePhotoStore
    .getState()
    .edit(photoId, (now) =>
      fillWords(now, step.id, { start: at.start, end: at.end }, said, frame),
    );
  if (here && filled) pickLetters(filled);
}
