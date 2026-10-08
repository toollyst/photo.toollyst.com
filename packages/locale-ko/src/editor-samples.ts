import type { Messages } from './messages';

// packages/editor-samples: the Samples gallery.
export const editorSamples: Messages = {
  Samples: '샘플',

  // The page.
  'Where to use each recipe': '레시피별 쓰임새',
  'Sample photos, ready for real jobs. Open a card to see its steps.':
    '실제 용도에 맞게 완성한 샘플 사진입니다. 카드를 열면 레이어를 볼 수 있습니다.',
  'Sample photo': '샘플 사진',
  'The sample photo before any recipe': '레시피를 적용하기 전의 샘플 사진',
  Original: '원본',
  'More recipes': '레시피 더 보기',

  // A card.
  Recipe: '레시피',
  Before: '이전',
  After: '이후',
  'An example photo after {name}': '{name} 적용 후의 예시 사진',
  'The sample photo before and after {name}': '{name} 적용 전후의 샘플 사진',
  'The sample photo after {name}': '{name} 적용 후의 샘플 사진',
  'Couldn’t load this example': '이 예시를 불러오지 못했습니다',
  'Couldn’t render this recipe': '이 레시피를 렌더링하지 못했습니다',
  'Open to try it on the sample': '열어서 샘플에 적용해 보세요',
  'Not rendered': '렌더링 안 됨',
  'Runs when opened': '열면 실행',
  'Rendering…': '렌더링 중…',
  Output: '출력',
  '1 layer': '레이어 1개',
  '{count} layers': '레이어 {count}개',

  // The `?` on a card: each layer and how it is set.
  'Steps in {name}': '{name}의 레이어',
  'Unavailable tool': '사용할 수 없는 도구',
  'default settings': '기본 설정',
  on: '켬',
  off: '끔',
  '{label} on {channels}': '{label} ({channels})',
  red: '빨강',
  green: '초록',
  blue: '파랑',

  // Opening a sample.
  'Couldn’t open the sample': '샘플을 열지 못했습니다',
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
