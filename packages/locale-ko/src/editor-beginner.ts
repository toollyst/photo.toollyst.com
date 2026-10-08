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

  // features/text-bar
  Bricolage: '브리콜라주',
  Clean: '깔끔한',
  Tall: '날씬한',
  Hand: '손글씨',
  Plain: '기본',
  'Color {color}': '색 {color}',

  // features/shape-bar
  Rounded: '둥근 사각형',
  Lavender: '라벤더',
  Clay: '클레이',
  Mint: '민트',
  Cream: '크림',

  // features/photo-bar
  Square: '정사각형',
  Wide: '와이드',
  'Cut out': '오려내기',
  'Keeps the person and clears the background.':
    '인물은 남기고 배경을 지웁니다.',
  'The background is cleared.': '배경을 지웠습니다.',
  'Cut out the person': '인물 오려내기',
  'Bring the background back': '배경 되돌리기',
  'Paint over what should go. The gap fills in from around it.':
    '지울 곳을 칠하세요. 빈 곳은 주변 모습으로 채워집니다.',
  'Start over': '다시 칠하기',

  // shared/ui/more-menu
  More: '더 보기',
  'Align on the photo': '사진에 정렬',
  'All settings': '모든 설정',
};
