import type { Messages } from './messages';

// packages/editor-beginner: the Beginner editor.
export const editorBeginner: Messages = {
  // widgets/top-bar
  'Edited just now': '방금 수정함',
  'Edited 1 minute ago': '1분 전에 수정함',
  'Edited {count} minutes ago': '{count}분 전에 수정함',
  'Edited 1 hour ago': '1시간 전에 수정함',
  'Edited {count} hours ago': '{count}시간 전에 수정함',

  // widgets/dock
  Select: '선택',
  Add: '추가',
  Redo: '다시 실행',

  // widgets/layer-stack
  'Show thumbnails only': '썸네일만 보기',
  'Show layer names': '레이어 이름 보기',
  Lock: '잠금',
  Unlock: '잠금 해제',
  Hide: '숨기기',
  'Bring forward': '앞으로 가져오기',
  'Send backward': '뒤로 보내기',

  // shared/ui/more-menu
  More: '더 보기',
  'Align on the photo': '사진에 정렬',
  'All settings': '모든 설정',
};
