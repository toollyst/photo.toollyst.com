import type { Messages } from './messages';

// packages/editor-samples: the Samples gallery.
export const editorSamples: Messages = {
  Samples: '샘플',

  // The page.
  Original: '원본',

  // A card.
  Recipe: '레시피',
  Before: '이전',
  After: '이후',
  Output: '출력',
  '1 layer': '레이어 1개',
  '{count} layers': '레이어 {count}개',

  // The `?` on a card: each layer and how it is set.
  on: '켬',
  off: '끔',
  red: '빨강',
  green: '초록',
  blue: '파랑',

  // Opening a sample.
  'Check your connection and try again.': '연결을 확인하고 다시 시도하세요.',

  // A sample opened in the studio, and its replay.
  'Sample · made with AI': '샘플 · AI로 만듦',
  'Sample · edited by hand': '샘플 · 직접 편집',
  'One prompt · 1 step': '요청 하나 · 1단계',
  'One prompt · {count} steps': '요청 하나 · {count}단계',
  '1 step · press a layer to see it then': '1단계 · 레이어를 누르면 그때 모습',
  '{count} steps · press a layer to see it then':
    '{count}단계 · 레이어를 누르면 그때 모습',
  'After step {step} of {count}': '{count}단계 중 {step}단계 뒤',
  'Watch how it was made': '만든 과정 보기',
  'Play the steps': '단계 재생',
  Pause: '일시 정지',
  Play: '재생',
  'Make one with my photo': '내 사진으로 만들기',
  'Use these on my photo': '내 사진에 적용',
  'Everything here is a layer. Change anything; the sample itself stays as it was.':
    '모두 레이어입니다. 무엇이든 바꿔 보세요. 샘플 자체는 그대로 남습니다.',
  'The look and the text come along. The crop is set again for each photo.':
    '보정과 글자가 함께 들어갑니다. 자르기는 사진마다 다시 맞춥니다.',
  'Back to the sample': '샘플로 돌아가기',
  'The request': '요청',
  'Replay · {step} of {count}': '다시 보기 · {count}단계 중 {step}',
  'Click anywhere to go back': '아무 곳이나 클릭하면 돌아갑니다',
  Replay: '다시 보기',
  Steps: '단계',
};
