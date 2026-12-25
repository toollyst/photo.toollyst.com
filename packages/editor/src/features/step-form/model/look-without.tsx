'use client';

import type { Reset } from '@photo/doc';
import { createContext, useContext } from 'react';

import { type Hold, useHold } from '../../../shared/lib/hooks/use-hold';

/** What a name stands for, to look at the photo without: what its reset puts back, asked for as it is held. */
export type Without = { photoId: string; reset: () => Reset | null };

/** Looks at the photo without that, for as long as its name (`name`, in the reader's words) is held. */
export type LookWithout = (of: Without, name: string) => Hold | null;

/** Given by the screen a form is on; without it a name is only pressed. */
export const LookWithoutContext = createContext<LookWithout | null>(null);

/** For the name of something set, to be held (`useHold`). */
export function useHeldName(of: Without | undefined, name: string) {
  const look = useContext(LookWithoutContext);
  return useHold(look && of ? () => look(of, name) : undefined);
}
