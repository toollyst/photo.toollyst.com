import { test } from '../fixtures';
import { typingByFinger } from './typing-finger';

/* Typing on the photo on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

typingByFinger();
