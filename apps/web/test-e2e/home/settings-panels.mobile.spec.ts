import { test } from '../fixtures';
import { everyPanel } from './settings-panels';

// The narrowest phone the rows are laid out for.
test.use({ viewport: { width: 360, height: 780 } });

everyPanel('on a phone 360 px wide');
