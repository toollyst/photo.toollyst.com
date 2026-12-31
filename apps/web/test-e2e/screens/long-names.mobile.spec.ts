import { test } from '../fixtures';
import { namesFit } from './long-names';

/* Layers' names on a phone: its row, and its sheet of values. */

for (const [width, height] of [
  [390, 844],
  [360, 640],
] as const) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });
    namesFit();
  });
}
