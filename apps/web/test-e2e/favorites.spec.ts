import { openValues } from './column';
import { ENGLISH, favoritesKept } from './favorites';

favoritesKept(
  'values starred are together over the others, set there or in their place, and stay',
  {
    words: ENGLISH,
    press: (on) => on.click(),
    role: 'menuitem',
    open: openValues,
  },
);
