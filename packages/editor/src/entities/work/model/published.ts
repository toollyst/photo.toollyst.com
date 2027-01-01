import type { PublishedFolder } from '@photo/doc';
import { create } from 'zustand';

import { translate } from '../../../shared/i18n';
import { readWorkPublished, writeWorkPublished } from '../lib/repository';
import { tellSetAside } from './set-aside';
import { keptChange } from './turns';

/** The folders photos were exported to and are kept up with, as kept on this device: null until read. */
export const usePublishedStore = create<{
  published: PublishedFolder[] | null;
}>()(() => ({ published: null }));

/** The folders, read from the device the first time. */
export async function loadPublished(): Promise<PublishedFolder[]> {
  const known = usePublishedStore.getState().published;
  if (known) return known;
  const { value: published, setAside } = await readWorkPublished();
  tellSetAside(translate('Your exported folders couldn’t be read'), setAside);
  usePublishedStore.setState({ published });
  return published;
}

/** Changes the folders in their turn, from what was kept last (`keptChange`). */
export const changePublished = keptChange(
  'published',
  loadPublished,
  async (published: PublishedFolder[]) => {
    usePublishedStore.setState({ published });
    await writeWorkPublished(published);
  },
  () => usePublishedStore.setState({ published: null }),
);
