import { test } from '../fixtures';
import { viewsTrueByFinger } from './refine-finger';

/*
 * The views of a refined edge on a phone's screen, 2.625 of its pixels to a CSS
 * px, the browser's own as in `refine-dense.spec.ts`.
 */

test.use({
  launchOptions: { args: ['--force-device-scale-factor=2.625'] },
});

viewsTrueByFinger();
