import type { PhotoStack } from '@photo/doc';
import { create } from 'zustand';

import { readWorkStacks, writeWorkStacks } from '../lib/repository';

/**
 * The stacks of works, as kept on this device: null until read. Changed
 * only through `saveStacks`, so the list and the file agree.
 */
export const useStacksStore = create<{ stacks: PhotoStack[] | null }>()(() => ({
  stacks: null,
}));

/** The stacks, read from the device the first time. */
export async function loadStacks(): Promise<PhotoStack[]> {
  const known = useStacksStore.getState().stacks;
  if (known) return known;
  const stacks = await readWorkStacks().catch(() => []);
  useStacksStore.setState({ stacks });
  return stacks;
}

/** Keeps the stacks as they now are. */
export async function saveStacks(stacks: PhotoStack[]) {
  useStacksStore.setState({ stacks });
  await writeWorkStacks(stacks);
}
