import { NO_PEOPLE, type PeopleIndex } from '@photo/doc';
import { create } from 'zustand';

import { readWorkPeople, writeWorkPeople } from '../lib/repository';

/**
 * The faces found in the photos and who they are, as kept on this device:
 * null until read. Changed only through `savePeople`, so the index and the
 * file agree.
 */
export const usePeopleStore = create<{ people: PeopleIndex | null }>()(() => ({
  people: null,
}));

/** The index, read from the device the first time. */
export async function loadPeople(): Promise<PeopleIndex> {
  const known = usePeopleStore.getState().people;
  if (known) return known;
  const people = await readWorkPeople().catch(() => NO_PEOPLE);
  usePeopleStore.setState({ people });
  return people;
}

/** Keeps the index as it now is. */
export async function savePeople(people: PeopleIndex) {
  usePeopleStore.setState({ people });
  await writeWorkPeople(people);
}
