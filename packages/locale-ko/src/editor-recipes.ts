import type { Messages } from './messages';

// packages/editor: recipes (features/presets).
export const editorRecipes: Messages = {
  // Saving and renaming a recipe.
  'Save as recipe': '레시피로 저장',
  'My recipe': '내 레시피',
  Cancel: '취소',
  Rename: '이름 바꾸기',

  // The recipes list.
  Recipes: '레시피',
  'Copy a link to {name}': '{name} 링크 복사',

  // Applying one.
  'Open a photo first': '먼저 사진을 여세요',
  '{name} applied': '{name} 적용됨',
  'Added to 1 photo.': '사진 1장에 추가했습니다.',
  'Added to {count} photos.': '사진 {count}장에 추가했습니다.',

  // Recipe links.
  'Link copied': '링크 복사됨',
  'Whoever opens it gets “{name}” on their photos.':
    "링크를 여는 사람의 사진에 '{name}' 레시피가 적용됩니다.",
  'Couldn’t copy the link': '링크를 복사하지 못했습니다',
  'This browser blocked the clipboard. Try again.':
    '이 브라우저가 클립보드를 막았습니다. 다시 시도하세요.',
  'This recipe link doesn’t work': '이 레시피 링크는 작동하지 않습니다',
  'It may be cut short. Ask for the link again.':
    '링크가 잘렸을 수 있습니다. 링크를 다시 받아 보세요.',
  'Shared recipe': '공유받은 레시피',
  '“{name}” added to your recipes': "'{name}' 레시피를 추가했습니다",
  'It is on your photos now.': '지금 사진에 적용되어 있습니다.',
  'Open photos and it goes on them.': '사진을 열면 적용됩니다.',

  // The looks' categories (engine-tools).
  Portraits: '인물',
};
