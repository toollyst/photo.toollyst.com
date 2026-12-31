import { shapesByFinger } from './bend-shapes-finger';
import { test } from './fixtures';

/* A shape bent, and on a wall, on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

shapesByFinger();
