import { test } from '../fixtures';
import { shapesByFinger } from './bend-shapes-finger';

/* A shape bent, and on a wall, on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

shapesByFinger();
