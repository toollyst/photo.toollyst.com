import type { PhotoStack } from '@photo/doc';
import { create } from 'zustand';

import { translate } from '../../../shared/i18n';

import { readWorkStacks, writeWorkStacks } from '../lib/repository';
import { tellSetAside } from './set-aside';
import { keptChange } from './turns';

/**
 * The stacks of works, as kept on this device: null until read. Changed
 * only through `changeKeptStacks`, so the list and the file agree.
 */
export const useStacksStore = create<{ stacks: PhotoStack[] | null }>()(() => ({
  stacks: null,
}));

/** The stacks, read from the device the first time. */
export async function loadStacks(): Promise<PhotoStack[]> {
  const known = useStacksStore.getState().stacks;
  if (known) return known;
  // A file that doesn't read is set aside; a device that can't read throws.
  const { value: stacks, setAside } = await readWorkStacks();
  tellSetAside(translate('Your stacks couldn’t be read'), setAside);
  useStacksStore.setState({ stacks });
  return stacks;
}

/** Keeps the stacks as they now are. */
async function saveStacks(stacks: PhotoStack[]) {
  useStacksStore.setState({ stacks });
  await writeWorkStacks(stacks);
}

/** Changes the stacks in their turn, from what was kept last (`keptChange`). */
export const changeKeptStacks = keptChange(
  'stacks',
  loadStacks,
  saveStacks,
  () => useStacksStore.setState({ stacks: null }),
);
