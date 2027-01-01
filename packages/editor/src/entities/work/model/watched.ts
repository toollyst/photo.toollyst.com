import type { WatchedFolder } from '@photo/doc';
import { create } from 'zustand';

import { translate } from '../../../shared/i18n';
import { readWorkWatched, writeWorkWatched } from '../lib/repository';
import { tellSetAside } from './set-aside';
import { keptChange } from './turns';

/** The folders looked in for photos that come there, as kept on this device: null until read. */
export const useWatchedStore = create<{ watched: WatchedFolder[] | null }>()(
  () => ({ watched: null }),
);

/** The folders, read from the device the first time. */
export async function loadWatched(): Promise<WatchedFolder[]> {
  const known = useWatchedStore.getState().watched;
  if (known) return known;
  const { value: watched, setAside } = await readWorkWatched();
  tellSetAside(translate('Your watched folders couldn’t be read'), setAside);
  useWatchedStore.setState({ watched });
  return watched;
}

/** Changes the folders in their turn, from what was kept last (`keptChange`). */
export const changeWatched = keptChange(
  'watched',
  loadWatched,
  async (watched: WatchedFolder[]) => {
    useWatchedStore.setState({ watched });
    await writeWorkWatched(watched);
  },
  () => useWatchedStore.setState({ watched: null }),
);
