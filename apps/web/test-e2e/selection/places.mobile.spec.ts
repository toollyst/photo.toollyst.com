import { test } from '../fixtures';
import { everyPlace } from './places';

// The smallest window the app has: everything still in it.
test.use({ viewport: { width: 360, height: 560 } });

everyPlace('on the smallest phone', { phone: true });
