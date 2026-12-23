import { create } from 'zustand';

import { settings } from '../../../shared/platform';

/** Which groups of a layer kind's settings a person opened or folded: this device's. */
const KEY = 'toollyst:setting-groups';

type Folds = Readonly<Record<string, Readonly<Record<string, boolean>>>>;

/** What is kept; nothing when the storage is blocked or holds something else. */
function kept(): Folds {
  try {
    const all = JSON.parse(settings().get(KEY) ?? '{}') as unknown;
    if (typeof all !== 'object' || !all || Array.isArray(all)) return {};
    return Object.fromEntries(
      Object.entries(all).filter(([, of]) => typeof of === 'object' && of),
    );
  } catch {
    return {};
  }
}

/** Null until the first change: then what is kept says. */
const useFolds = create<{ folds: Folds | null }>(() => ({ folds: null }));

/** The groups of a layer kind opened (true) or folded (false) by hand. */
export const useOpenGroups = (
  kind: string,
): Readonly<Record<string, boolean>> => {
  const folds = useFolds((s) => s.folds);
  return (folds ?? kept())[kind] ?? {};
};

/** Opens or folds groups of a kind, and remembers it. */
export function setGroupsOpen(
  kind: string,
  groups: readonly string[],
  open: boolean,
) {
  if (!groups.length) return;
  const all = useFolds.getState().folds ?? kept();
  const folds = {
    ...all,
    [kind]: {
      ...all[kind],
      ...Object.fromEntries(groups.map((id) => [id, open])),
    },
  };
  useFolds.setState({ folds });
  try {
    settings().set(KEY, JSON.stringify(folds));
  } catch {
    // Blocked: it holds for this visit.
  }
}
