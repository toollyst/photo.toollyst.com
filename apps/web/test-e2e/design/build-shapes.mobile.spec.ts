import { buildByFinger } from './build-shapes-finger';
import { test } from './fixtures';

/* Shapes built on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

buildByFinger();
