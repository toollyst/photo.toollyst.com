import { create } from 'zustand';

import type { HomeShelf } from '../../../shared/lib/studio-path';

/**
 * Which shelf Home shows, Recent or Samples. It outlives Home itself (Home
 * goes while a photo is open), so Back from a photo finds the shelf it was
 * opened from; on the studio's own Home the address says it too
 * (`/recent`, `/samples`: navigation.ts).
 */
export const useHomeShelf = create<{ shelf: HomeShelf }>(() => ({
  shelf: 'recent',
}));

/** Shows a shelf of Home: the person's choice, a new address. */
export const showShelf = (shelf: HomeShelf) => useHomeShelf.setState({ shelf });
