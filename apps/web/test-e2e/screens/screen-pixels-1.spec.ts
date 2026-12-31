import { test } from '../fixtures';
import { pixelsTrue } from '../screen-pixels';

test.use({
  deviceScaleFactor: 1,
  launchOptions: { args: ['--force-device-scale-factor=1'] },
});

pixelsTrue(1);
