import {
  flowedTextFit,
  type Size,
  textLetters,
  wrappedTextFit,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { stepLayers } from '../step-layers';
import { editText, typeText } from './text-style';

/*
 * Words to fill a text with before its own are there (Illustrator's Fill
 * with Placeholder Text), to see how it is set: Latin nobody reads, as
 * printers use, or Korean that says nothing in particular.
 */

const LATIN =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.';
const KOREAN =
  '이 자리에 들어갈 글을 대신하는 문장입니다. 글의 길이와 줄 간격, 글꼴의 느낌을 보려고 먼저 채워 둡니다. 아침 햇살이 창가에 천천히 번지고, 골목 끝 가게에서는 갓 구운 빵 냄새가 납니다. 사람들은 저마다 다른 걸음으로 같은 길을 지나갑니다. 오후가 되면 바람이 조금 차가워지고, 나무 그림자는 길 건너까지 길어집니다. 진짜 글이 준비되면 이 문장은 모두 지우고 그 글을 넣으면 됩니다.';

export const SAMPLE_WORDS = ['latin', 'korean'] as const;
export type SampleWords = (typeof SAMPLE_WORDS)[number];
const SAID: Record<SampleWords, readonly string[]> = {
  latin: LATIN.split(' '),
  korean: KOREAN.split(' '),
};
/** So many in a text with no box to fill. */
const FEW = 6;
/** A box is never filled with more. */
const MOST = 20_000;

/** `count` of the words, from the first and around again. */
function sampleOf(words: readonly string[], count: number): string {
  return Array.from({ length: count }, (_, i) => words[i % words.length]).join(
    ' ',
  );
}

/** Whether a text, as it would be, is all within its boxes. */
function fits(step: Step, frame: Size): boolean {
  const props = stepLayers(step)?.[0]?.props;
  if (!props) return false;
  const flowed = flowedTextFit(props, frame);
  if (flowed) return flowed.hidden === 0;
  const wrapped = wrappedTextFit(props, frame);
  const { height } = props.placement as { height: number };
  return !!wrapped && wrapped.height <= height * 1.001;
}

/**
 * Words put where letters [start, end) of a text are: as many as its box
 * has room for, or a few in one that grows with them. Null when the step is
 * no text, or there is room for none.
 */
export function fillWords(
  photo: PhotoDocument,
  stepId: string,
  at: { start: number; end: number },
  said: SampleWords,
  frame: Size,
): Edit<{ start: number; end: number }> | null {
  const step = photo.steps.find(({ id }) => id === stepId);
  if (step?.toolId !== 'layer:text') return null;
  const words = SAID[said];
  const boxed =
    step.values.fit === 'wrap' &&
    step.values.position === 'free' &&
    !!textLetters(stepLayers(step)?.[0]?.props ?? {}, frame);
  const withWords = (count: number) =>
    editText(photo, stepId, at.start, at.end, sampleOf(words, count));
  let count = FEW;
  if (boxed) {
    const room = (many: number) => {
      const made = withWords(many)?.steps.find(({ id }) => id === stepId);
      return !!made && fits(made, frame);
    };
    let low = 0;
    let high = FEW;
    while (high < MOST && room(high)) {
      low = high;
      high *= 2;
    }
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (room(middle)) low = middle;
      else high = middle;
    }
    // One with no height yet takes a few, and grows with them.
    count = low || FEW;
  }
  const text = sampleOf(words, count);
  const made = typeText(photo, stepId, at, text, frame);
  return (
    made && {
      ...made,
      label: 'Sample words',
      result: { start: at.start, end: at.start + Array.from(text).length },
    }
  );
}
