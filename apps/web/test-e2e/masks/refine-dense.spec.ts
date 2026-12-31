import { test } from '../fixtures';
import { viewsPushedTrue, viewsShowTrue } from './refined';

/*
 * The views of a refined edge on a laptop's screen, two of its pixels to a
 * CSS px (docs/build/items/S-22.md). The browser itself has them, as there:
 * one that only plays them for a page lays it out in CSS px, and rounds
 * where the photo goes otherwise.
 */

test.use({
  viewport: { width: 1512, height: 982 },
  deviceScaleFactor: 2,
  launchOptions: { args: ['--force-device-scale-factor=2'] },
});

viewsShowTrue();
viewsPushedTrue();
