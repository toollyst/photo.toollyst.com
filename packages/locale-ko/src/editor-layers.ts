import type { Messages } from './messages';

// packages/editor-layers: the Layers window.
export const editorLayers: Messages = {
  // The panel and its shortcuts.
  Layers: '레이어',
  'Layers (Pro)': '레이어 (Pro)',
  'Pick several': '여러 개 선택',
  'Group on a layer / ungroup': '한 레이어로 그룹 / 그룹 해제',
  Duplicate: '복제',
  Delete: '삭제',
  'Lock or unlock': '잠금 / 잠금 해제',
  'Move up / down': '위로 / 아래로 이동',
  'Select the layer above / below': '위 / 아래 레이어 선택',
  'Nudge the selected box 1 px (⇧ 10 px)': '선택한 상자를 1 px 이동 (⇧ 10 px)',

  // Rows.
  Background: '배경',
  Output: '출력',
  'Unavailable tool': '사용할 수 없는 도구',
  hidden: '숨김',
  'Layer · 1 tool': '레이어 · 도구 1개',
  'Layer · {count} tools': '레이어 · 도구 {count}개',
  'Layer · 1 item': '레이어 · 항목 1개',
  'Layer · {count} items': '레이어 · 항목 {count}개',
  'Empty layer': '빈 레이어',
  'Tool · 1 layer': '도구 · 레이어 1개',
  'Tool · {count} layers': '도구 · 레이어 {count}개',
  'Recipe · 1 layer': '레시피 · 레이어 1개',
  'Recipe · {count} layers': '레시피 · 레이어 {count}개',
  'Hide the layers in {name}': '{name}의 레이어 숨기기',
  'Show the layers in {name}': '{name}의 레이어 표시',
  '{name} layers': '{name} 레이어',

  // The window's head and its empty state.
  'Add a tool': '도구 추가',
  'No photo selected': '선택한 사진 없음',
  'What you add to a photo stacks up here, newest on top.':
    '사진에 추가한 것이 여기에 쌓입니다. 최신 항목이 맨 위입니다.',
};
