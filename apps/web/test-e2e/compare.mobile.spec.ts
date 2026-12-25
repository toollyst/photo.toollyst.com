import { compareByFinger } from './compare-finger';
import { test } from './fixtures';

/* The photo compared with how it was on a phone, as narrow as they come. */

test.use({ viewport: { width: 360, height: 740 } });

compareByFinger();
