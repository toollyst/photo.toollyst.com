import { test } from '../fixtures';
import { pixelsTrue } from '../screen-pixels';

test.use({
  deviceScaleFactor: 1.5,
  launchOptions: { args: ['--force-device-scale-factor=1.5'] },
});

pixelsTrue(1.5);
