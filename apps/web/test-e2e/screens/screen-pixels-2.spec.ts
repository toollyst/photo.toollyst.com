import { test } from '../fixtures';
import { pixelsTrue } from '../screen-pixels';

test.use({
  deviceScaleFactor: 2,
  launchOptions: { args: ['--force-device-scale-factor=2'] },
});

pixelsTrue(2);
