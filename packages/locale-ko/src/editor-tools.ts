import type { Messages } from './messages';

// packages/editor-tools: the Tools, Elements and Recipes window.
export const editorTools: Messages = {
  // The window and its tabs.
  Tools: '도구',
  Elements: '요소',
  Recipes: '레시피',
  Starred: '별표',
  'Ready-made': '준비된 레이어',
  'A layer holds text, shapes and images. Start from a ready-made one, or add things one by one.':
    '레이어에는 텍스트, 도형, 이미지를 올립니다. 준비된 레이어로 시작하거나 하나씩 추가하세요.',
  'A recipe adds several layers at once. Save your own from the Layers window.':
    '레시피는 여러 레이어를 한 번에 추가합니다. 레이어 창에서 내 레시피를 저장하세요.',
  'Add {name} above the selected layer, or drag it into Layers':
    '선택한 레이어 위에 {name} 추가, 또는 레이어 창으로 드래그',
  'Add a {name} layer above the selected one, or drag it into Layers':
    '선택한 레이어 위에 {name} 레이어 추가, 또는 레이어 창으로 드래그',
  'Star {name}': '{name}에 별표',
  'Unstar {name}': '{name} 별표 해제',

  // With no photo open.
  'Open a photo first': '먼저 사진을 여세요',
  'Tools are added to the photo you have open.':
    '도구는 열려 있는 사진에 추가됩니다.',
  'Layers are added to the photo you have open.':
    '레이어는 열려 있는 사진에 추가됩니다.',

  // ⌘K.
  'Ready-made layers': '준비된 레이어',
  'Add {name}': '{name} 추가',
  'Apply {name}': '{name} 적용',
  'Add {name} layer': '{name} 레이어 추가',
  '{name} layer': '{name} 레이어',
  // Words ⌘K searches by, next to the English ones.
  starred: '별표 즐겨찾기',
  preset: '레시피 프리셋',
  layer: '레이어',
  'ready-made layer': '준비된 레이어',
};
