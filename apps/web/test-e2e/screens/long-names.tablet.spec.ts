import { test } from '../fixtures';
import { namesFit } from './long-names';

/* Layers' names on a tablet, its layers under the photo or beside it. */

for (const [width, height] of [
  [820, 1180],
  [1180, 820],
] as const) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });
    namesFit();
  });
}
