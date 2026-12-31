import { test } from '../fixtures';
import { wordsByFinger } from './find-words-finger';

/* The words of the photo's texts and their styles, on a phone. */

test.use({ viewport: { width: 390, height: 844 } });

wordsByFinger();
