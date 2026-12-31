import { test } from '../fixtures';
import { penByFinger } from './pen-finger';

/* The pen on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

penByFinger();
