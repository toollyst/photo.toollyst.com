import type { Messages } from './messages';

// packages/editor-properties: the Properties window.
export const editorProperties: Messages = {
  Properties: '속성',
  Histogram: '히스토그램',
  'Nothing selected': '선택한 항목 없음',
  'Open a photo and pick a step. Its settings show up here.':
    '사진을 열고 레이어를 선택하세요. 설정이 여기에 표시됩니다.',

  // The background: the photo as it was opened.
  Background: '배경',
  'About the background': '배경 도움말',
  'The photo as you opened it, under every layer. Layers never change it.':
    '처음 연 그대로의 사진으로, 모든 레이어 아래에 있습니다. 레이어는 이 사진을 바꾸지 않습니다.',
  File: '파일',
  Size: '크기',
  Format: '형식',
  'File size': '파일 크기',
  Camera: '카메라',
  Taken: '촬영일',
  Location: '위치',
  Included: '포함됨',
  'This file records where the photo was taken. Anyone you send it to can see the place.':
    '이 파일에는 사진을 찍은 위치가 기록되어 있습니다. 파일을 받는 사람은 누구나 그 장소를 볼 수 있습니다.',
  'Remove metadata': '메타데이터 삭제',

  // A tool's or a recipe's group.
  '{name} tool': '{name} 도구',
  '{name} recipe': '{name} 레시피',
  Tool: '도구',
  Recipe: '레시피',
  'These steps were added together. Pick one to change its settings.':
    '함께 추가된 레이어입니다. 하나를 골라 설정을 바꾸세요.',
  'Ungroup steps': '그룹 해제',
  'Remove tool': '도구 삭제',
  'Remove recipe': '레시피 삭제',

  // A layer or a tool.
  'Unavailable tool': '사용할 수 없는 도구',
  'This tool is no longer available. Remove the step to continue.':
    '이 도구는 더 이상 사용할 수 없습니다. 계속하려면 이 레이어를 삭제하세요.',
  '{name} layer settings': '{name} 레이어 설정',
  '{name} settings': '{name} 설정',
  'Back to Output': '출력으로 돌아가기',
  Layer: '레이어',
  Name: '이름',
  'About {name}': '{name} 도움말',
  'Changes apply as you edit and the steps below update. ⌘Z undoes.':
    '편집하는 대로 적용되고 아래 레이어가 업데이트됩니다. ⌘Z로 실행 취소합니다.',

  // The output, with its canvas and export settings.
  Output: '출력',
  'About the output': '출력 도움말',
  'The output is what all the layers make together, framed by the canvas settings and saved with the export settings below.':
    '출력은 모든 레이어가 함께 만든 결과입니다. 아래의 캔버스 설정으로 틀을 잡고 내보내기 설정으로 저장합니다.',
  Pages: '페이지',
  'Layers shown': '표시된 레이어',
  '{shown} of {all}': '{all}개 중 {shown}개',
  Canvas: '캔버스',
  'Canvas settings': '캔버스 설정',
  'Crop, resize and rotate from Tools show here.':
    '도구에서 추가한 자르기, 크기 조절, 회전이 여기에 표시됩니다.',
  Export: '내보내기',
  'Export settings': '내보내기 설정',
  'Format, quality and file size from Tools show here.':
    '도구에서 추가한 형식, 품질, 파일 크기가 여기에 표시됩니다.',
  hidden: '숨김',
};
