import type { PeopleIndex } from '@photo/doc';
import { create } from 'zustand';

import { translate } from '../../../shared/i18n';

import { readWorkPeople, writeWorkPeople } from '../lib/repository';
import { tellSetAside } from './set-aside';
import { keptChange } from './turns';

/**
 * The faces found in the photos and who they are, as kept on this device:
 * null until read. Changed only through `changeKeptPeople`, so the index
 * and the file agree.
 */
export const usePeopleStore = create<{ people: PeopleIndex | null }>()(() => ({
  people: null,
}));

/** The index, read from the device the first time. */
export async function loadPeople(): Promise<PeopleIndex> {
  const known = usePeopleStore.getState().people;
  if (known) return known;
  // A file that doesn't read is set aside; a device that can't read throws.
  const { value: people, setAside } = await readWorkPeople();
  tellSetAside(translate('Your people couldn’t be read'), setAside);
  usePeopleStore.setState({ people });
  return people;
}

/** Keeps the index as it now is. */
async function savePeople(people: PeopleIndex) {
  usePeopleStore.setState({ people });
  await writeWorkPeople(people);
}

/** Changes the people in their turn, from what was kept last (`keptChange`). */
export const changeKeptPeople = keptChange(
  'people',
  loadPeople,
  savePeople,
  () => usePeopleStore.setState({ people: null }),
);
