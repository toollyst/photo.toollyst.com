import { create } from 'zustand';

import { translate } from '../../../shared/i18n';
import { readWorkSmalls, writeWorkSmalls } from '../lib/repository';
import { tellSetAside } from './set-aside';
import { keptChange } from './turns';

/** The photos kept small too, by their works: how long a side, and how many bytes. */
export type SmallCopies = Readonly<
  Record<
    string,
    {
      side: number;
      bytes: number;
      /** Its work was last saved on the small one: what models drew then is not the photo's own. */
      used?: true;
    }
  >
>;

/** Which photos are kept small too; null until read. */
export const useSmallStore = create<{ small: SmallCopies | null }>()(() => ({
  small: null,
}));

export async function loadSmall(): Promise<SmallCopies> {
  const known = useSmallStore.getState().small;
  if (known) return known;
  const { value: small, setAside } = await readWorkSmalls();
  tellSetAside(
    translate('The list of small copies couldn’t be read'),
    setAside,
  );
  useSmallStore.setState({ small });
  return small;
}

/** Changes the list in its turn, from what was kept last (`keptChange`). */
export const changeSmall = keptChange(
  'small',
  loadSmall,
  async (small: SmallCopies) => {
    useSmallStore.setState({ small });
    await writeWorkSmalls(small);
  },
  () => useSmallStore.setState({ small: null }),
);
