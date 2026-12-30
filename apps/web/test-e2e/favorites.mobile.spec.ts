import { openValues } from './column';
import { ENGLISH, favoritesKept } from './favorites';

favoritesKept('values are starred by a finger, in a sheet', {
  words: ENGLISH,
  press: (on) => on.tap(),
  role: 'button',
  open: openValues,
});
