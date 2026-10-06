import type { Messages } from './messages';

// packages/editor-photos: the Photos window.
export const editorPhotos: Messages = {
  Photos: '사진',
  Updating: '업데이트 중',
  '1 layer': '레이어 1개',
  '{count} layers': '레이어 {count}개',

  // Removing a photo.
  'Remove {name}': '{name} 삭제',
  'Remove {name}?': '{name} 삭제할까요?',
  'The photo and its layers are discarded and deleted from {device}. Download the output first if you need it.':
    '사진과 레이어가 사라지고 {device}에서도 삭제됩니다. 필요하면 먼저 출력을 다운로드하세요.',
  'The photo and its layers are discarded. Download the output first if you need it.':
    '사진과 레이어가 사라집니다. 필요하면 먼저 출력을 다운로드하세요.',
  Cancel: '취소',
  Remove: '삭제',

  // The host's words for where the editor runs (`hostWords()`), said inside
  // the sentences above.
  'this browser': '이 브라우저',
  'This browser': '이 브라우저',
  'this tab': '이 탭',
  'This tab': '이 탭',

  // Before any photo.
  'Restoring saved photos…': '저장된 사진을 복원하는 중…',
  'No photos yet': '아직 사진이 없습니다',
  'Open a photo, then add tools to it in order.':
    '사진을 연 다음 도구를 차례로 추가하세요.',
  'Open photo': '사진 열기',
};
