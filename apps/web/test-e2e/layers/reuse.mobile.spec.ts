import { test } from '../fixtures';
import { reuseByFinger } from './reuse-finger';

/* Copies and repeats on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

reuseByFinger();
