import { test } from '../fixtures';
import { profileAssigned } from './assign-profile';

test.use({ colorScheme: 'dark' });

profileAssigned(
  'a photo’s profile is set by a finger, in Korean, in the dark',
  {
    words: { more: '더 보기', open: '색 프로파일…' },
    path: '/ko',
    press: (on) => on.tap(),
    role: 'menuitem',
  },
);
