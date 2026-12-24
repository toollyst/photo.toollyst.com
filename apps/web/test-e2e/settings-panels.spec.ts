import { test } from '@playwright/test';

import { everyPanel } from './settings-panels';

// Where the column is at its narrowest: 280 px in a window under 1200.
test.use({ viewport: { width: 1024, height: 768 } });

everyPanel('in the column at its narrowest');
