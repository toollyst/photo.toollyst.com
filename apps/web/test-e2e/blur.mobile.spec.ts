import { blurByFinger } from './blur-finger';
import { test } from './fixtures';

/* A blur on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

blurByFinger();
