import { test } from '../fixtures';
import { pixelsTrue } from '../screen-pixels';

test.use({
  deviceScaleFactor: 3,
  launchOptions: { args: ['--force-device-scale-factor=3'] },
});

pixelsTrue(3);
