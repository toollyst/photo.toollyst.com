import type { SaveFolder } from '@photo/platform';
import { useEffect, useState } from 'react';

import { saveFolders } from '../../../shared/platform';

/** How many of these files the folder has already, by name. */
export function useNamesThere(
  folder: SaveFolder | null,
  names: readonly string[],
): number {
  const [there, setThere] = useState(0);
  const asked = names.join('\n').toLowerCase();
  useEffect(() => {
    const folders = saveFolders();
    if (!folders || !folder || !asked) return setThere(0);
    let isAsked = true;
    void folders
      .names(folder)
      // One that may not be read yet is told of once it is.
      .catch(() => [])
      .then((all) => {
        if (!isAsked) return;
        const taken = new Set(all.map((name) => name.toLowerCase()));
        setThere(asked.split('\n').filter((name) => taken.has(name)).length);
      });
    return () => {
      isAsked = false;
    };
  }, [folder, asked]);
  return there;
}
