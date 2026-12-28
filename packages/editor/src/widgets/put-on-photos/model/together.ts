import { SYNC_PARTS } from '@photo/doc';

import { setAutoSync, useAutoSync } from '../../../entities/photo';
import { ONE_PHOTOS } from '../lib/words';

/** Whether a change to one open photo is made on the others too. */
export const useTogether = () => useAutoSync((s) => s.sync !== null);

/**
 * Changes all open photos together, whichever is changed, or each alone
 * again: Lightroom's Auto Sync. A crop, retouching and layers stay each
 * photo's own.
 */
export const changeTogether = (on: boolean) =>
  setAutoSync(
    on
      ? {
          from: null,
          parts: SYNC_PARTS.filter((part) => !ONE_PHOTOS.has(part)),
        }
      : null,
  );
