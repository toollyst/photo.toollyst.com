import { test } from '../fixtures';
import { historyByFinger } from './history-finger';

/* The history on a phone, as narrow as they come. */

test.use({ viewport: { width: 360, height: 740 } });

historyByFinger();
