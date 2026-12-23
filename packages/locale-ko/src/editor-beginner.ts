import type { Messages } from './messages';

// packages/editor-beginner: the Beginner editor.
export const editorBeginner: Messages = {
  // widgets/dock
  Select: '선택',
  'Hand tool': '손 도구',
  Add: '추가',
  Redo: '다시 실행',

  // features/view-zoom
  Zoom: '확대/축소',
  'Zoom out': '축소',
  'Zoom in': '확대',
  'Fit on screen': '화면에 맞추기',
  '{level}, fit on screen': '{level}, 화면에 맞추기',

  // widgets/layer-stack
  'This layer couldn’t be drawn': '이 레이어를 그리지 못했습니다',
  '{layer} couldn’t be drawn: see why':
    '{layer} 레이어를 그리지 못했습니다: 이유 보기',
  '{layer}, couldn’t be drawn': '{layer}, 그리지 못함',
  'Show thumbnails only': '썸네일만 보기',
  'Show layer names': '레이어 이름 보기',
  Lock: '잠금',
  Unlock: '잠금 해제',
  Hide: '숨기기',
  'Bring forward': '앞으로 가져오기',
  'Send backward': '뒤로 보내기',

  // features/text-bar
  'From the photo': '사진의 색',
  Bricolage: '브리콜라주',
  Clean: '고딕',
  Tall: '장체',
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
  'Cut out': '오려내기',
  'Keeps the person and clears the background.':
    '인물은 남기고 배경을 지웁니다.',
  'What Cut out does': '오려내기 설명',
  'How Erase works': '지우기 설명',
  'Cut out the person': '인물 오려내기',
  'Bring the background back': '배경 되돌리기',
  'Paint over what should go. The gap fills in from around it.':
    '지울 곳을 칠하세요. 빈 곳은 주변 모습으로 채워집니다.',
  'Start over': '다시 칠하기',

  // features/add-items, widgets/add-sheet
  Shapes: '도형',
  Images: '이미지',
  'Rounded rectangle': '둥근 사각형',
  'From your files': '내 파일에서',
  'Another open photo': '열린 다른 사진',
  'Open another photo first': '먼저 다른 사진을 여세요',
  'Then it can go on this one.': '그러면 이 사진 위에 넣을 수 있습니다.',
  Paste: '붙여넣기',
  'Press ⌘V to paste a picture': '⌘V를 눌러 그림을 붙여넣으세요',
  'It goes on the photo as a layer.': '사진 위에 레이어로 들어갑니다.',
  'Cut out a person': '인물 오려내기',
  'Click to add · drag onto the photo': '클릭해서 추가 · 사진 위로 끌어 놓기',
  Close: '닫기',

  // widgets/export-sheet
  'This photo couldn’t be calculated': '사진을 계산하지 못했습니다',
  'A layer couldn’t be drawn and won’t be in the file':
    '그리지 못한 레이어 1개는 파일에서 빠집니다',
  '{count} layers couldn’t be drawn and won’t be in the file':
    '그리지 못한 레이어 {count}개는 파일에서 빠집니다',
  '{layer} of {photo}': '{photo}의 {layer}',
  'For sharing and posting.': '공유하고 올리기에 좋습니다.',
  'Sharp edges, keeps transparency.': '가장자리가 선명하고 투명함을 지킵니다.',
  'Smaller files for the web.': '웹용으로 더 작은 파일입니다.',
  'One page, ready to print.': '인쇄할 수 있는 한 쪽입니다.',
  'Opens in Photoshop with every layer.':
    '모든 레이어째 Photoshop에서 열립니다.',
  Project: '프로젝트',
  'A .toollyst file: open it here later and keep editing.':
    '.toollyst 파일: 나중에 여기서 열어 이어서 편집합니다.',
  'About {size}': '약 {size}',
  Copy: '복사',
  'Save…': '저장…',
  Copied: '복사했습니다',
  'Couldn’t copy the photo': '사진을 복사하지 못했습니다',
  'Save it instead.': '대신 저장하세요.',
  'Couldn’t export the photo': '사진을 내보내지 못했습니다',
  'Saved, not quite as asked': '저장했지만 요청과 조금 다릅니다',

  // widgets/beginner-stage
  'Recalculating…': '다시 계산하는 중…',
  '{done} of {total}': '{done}/{total}',

  // widgets/all-settings

  // pages/beginner-editor
  Editor: '편집기',

  // shared/ui/more-menu
  More: '더 보기',
  'Align on the photo': '사진에 정렬',
  'All settings': '모든 설정',

  // features/adjust-pop, features/crop-pop
  Reset: '초기화',
  'Rotate left 90°': '왼쪽으로 90° 회전',
  Flip: '뒤집기',

  // Said elsewhere before too.
  Middle: '중간',
  Export: '내보내기',
  Show: '표시',
  Looks: '스타일',
  Story: '스토리',

  // Settings › Keys: the editor's keys.
  'Hand while held': '누르는 동안 손',
  'Move by 1 px (⇧ 10 px)': '1 px 옮기기(⇧ 10 px)',
  'Select the layer above': '위 레이어 선택',
  'Select the layer below': '아래 레이어 선택',
  'Take apart': '풀기',
  Before: '이전',
  After: '이후',
};
