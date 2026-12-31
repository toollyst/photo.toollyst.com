import { test } from '../fixtures';
import { compareByFinger } from './compare-finger';

/* The photo compared with how it was on a phone, as narrow as they come. */

test.use({ viewport: { width: 360, height: 740 } });

compareByFinger();
