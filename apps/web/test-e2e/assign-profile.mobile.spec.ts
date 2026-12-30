import { profileAssigned } from './assign-profile';

profileAssigned('a photo’s profile is set by a finger, in a sheet', {
  words: { more: 'More', open: 'Color profile…' },
  press: (on) => on.tap(),
  role: 'button',
});
