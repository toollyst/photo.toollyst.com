import { test } from '../fixtures';
import { handPathsByFinger } from './hand-paths-finger';

/* The pencil on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

handPathsByFinger();
