import { test } from '../fixtures';
import { openValues } from './column';
import { favoritesKept } from './favorites';

test.use({ colorScheme: 'dark' });

favoritesKept('values are starred by a finger, in Korean and in the dark', {
  words: {
    more: '더 보기',
    pick: '자주 쓰는 값 고르기',
    done: '완료',
    favorites: '자주 쓰는 값',
    exposure: '노출',
    effects: '효과',
  },
  path: '/ko',
  press: (on) => on.tap(),
  role: 'menuitem',
  open: openValues,
});
