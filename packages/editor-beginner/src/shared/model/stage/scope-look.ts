import { msg } from '@photo/editor';
import { settings } from '@photo/editor/platform';
import type { ScopeKind } from '@photo/engine';
import { create } from 'zustand';

import { NOTATIONS, type Notation } from '../../lib/said-color';

/*
 * What the box over the photo's values shows of its light and color, and
 * how a color is said in numbers: the same for every photo, and the next
 * time.
 */

export type ScopeView = 'histogram' | ScopeKind;
export const SCOPE_VIEWS: readonly { view: ScopeView; name: string }[] = [
  { view: 'histogram', name: msg('Histogram') },
  { view: 'vectorscope', name: msg('Vectorscope') },
  { view: 'waveform', name: msg('Waveform') },
  { view: 'parade', name: msg('RGB parade') },
];

type Look = {
  view: ScopeView;
  /** The middle of the vectorscope twice as large: most of a photo is there. */
  near: boolean;
  notation: Notation;
};

const KEY = 'toollyst:scope';
const FIRST: Look = { view: 'histogram', near: false, notation: 'rgb' };

function kept(): Look {
  try {
    const said = JSON.parse(settings().get(KEY) ?? '{}') as Partial<Look>;
    return {
      view:
        SCOPE_VIEWS.find(({ view }) => view === said.view)?.view ?? 'histogram',
      near: said.near === true,
      notation: NOTATIONS.find((each) => each === said.notation) ?? 'rgb',
    };
  } catch {
    return FIRST;
  }
}

export const useScopeLook = create<Look>(() =>
  typeof window === 'undefined' ? FIRST : kept(),
);

export function setScopeLook(look: Partial<Look>) {
  useScopeLook.setState(look);
  try {
    settings().set(KEY, JSON.stringify(useScopeLook.getState()));
  } catch {
    // As it is till the app is closed.
  }
}

/** How tall the box is, in rem: a vectorscope is as tall as it is wide. */
export const SCOPE_TALL: Readonly<Record<ScopeView, number>> = {
  histogram: 5,
  vectorscope: 13,
  waveform: 8,
  parade: 8,
};
