import { test } from '../fixtures';
import { solidByFinger } from './three-d-finger';

/* A 3D object on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

solidByFinger();
