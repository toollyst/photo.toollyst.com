import { test } from '../fixtures';
import { buildByFinger } from './build-shapes-finger';

/* Shapes built on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

buildByFinger();
