import type { Messages } from './messages';

// packages/editor: recipes (features/presets).
export const editorRecipes: Messages = {
  // Saving and renaming a recipe.
  'Save as recipe': '레시피로 저장',
  'Rename recipe': '레시피 이름 바꾸기',
  'Apply these layers to any photo in one click. Recipes are kept in this browser.':
    '클릭 한 번으로 이 레이어들을 어느 사진에나 적용합니다. 레시피는 이 브라우저에 보관됩니다.',
  'Recipe name': '레시피 이름',
  'My recipe': '내 레시피',
  'Unavailable tool': '사용할 수 없는 도구',
  'Shown in Quick': 'Quick에 표시',
  'Nothing pinned, so Quick applies it as it is. Pin settings with the pin next to them in Properties.':
    '고정한 설정이 없어 Quick은 그대로 적용합니다. 속성에서 설정 옆의 핀으로 고정하세요.',
  Cancel: '취소',
  Rename: '이름 바꾸기',
  'Save recipe': '레시피 저장',
  'Recipe saved': '레시피 저장됨',
  '{name} is in Recipes in the Tools window, and in Quick.':
    '{name} 레시피는 도구 창의 레시피와 Quick에 있습니다.',

  // The recipes list.
  Recipes: '레시피',
  'Saved from your layers.': '내 레이어에서 저장한 레시피입니다.',
  ', {count} steps': ', 레이어 {count}개',
  'Copy a link to {name}': '{name} 링크 복사',

  // Applying one.
  'Open a photo first': '먼저 사진을 여세요',
  'Recipes are applied to the photo you have open.':
    '레시피는 열려 있는 사진에 적용됩니다.',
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
