import { test } from '../fixtures';
import { namesFit } from './long-names';

/* Layers' names in the column on the right, at its usual width and its narrowest. */

for (const [width, height] of [
  [1280, 800],
  [1024, 768],
] as const) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });
    namesFit();
  });
}
