import { test } from '../fixtures';
import { lettersByFinger } from './letters-finger';

/* The letters of a font and lists, on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

lettersByFinger();
