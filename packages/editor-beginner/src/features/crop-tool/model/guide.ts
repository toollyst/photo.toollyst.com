import { type KeyCommand, msg } from '@photo/editor';
import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

import { GUIDES, type Guide, leans, WAYS } from '../lib/guides';

/*
 * What a crop is composed by, and which way it is turned: kept on this
 * device, no part of a photo.
 */

/** The crop's keys, answered while it is in hand; its shape goes on its side by the brush's X. */
export const CROP_KEYS = {
  guide: {
    id: 'crop.guide',
    what: msg('Next composition guide'),
    keys: ['o'],
  },
  way: {
    id: 'crop.guide-way',
    what: msg('Turn the composition guide'),
    keys: ['shift+o'],
  },
} satisfies Record<string, KeyCommand>;

export const GUIDE_NAMES: Readonly<Record<Guide, string>> = {
  none: msg('No guide'),
  thirds: msg('Thirds'),
  grid: msg('Grid'),
  diagonal: msg('Diagonals'),
  triangle: msg('Triangles'),
  golden: msg('Golden ratio'),
  spiral: msg('Golden spiral'),
};

type Kept = { guide: Guide; way: number };

const KEY = 'toollyst:crop-guide';
const FIRST: Kept = { guide: 'thirds', way: 0 };

function kept(): Kept {
  try {
    const { guide, way } = JSON.parse(settings().get(KEY) ?? '{}');
    return {
      guide: GUIDES.find((each) => each === guide) ?? FIRST.guide,
      way: Number.isInteger(way) ? Math.abs(way) % WAYS : FIRST.way,
    };
  } catch {
    // Storage refused: as it starts.
    return FIRST;
  }
}

export const useGuide = create<Kept>(() =>
  typeof window === 'undefined' ? FIRST : kept(),
);

export function setGuide(next: Partial<Kept>) {
  useGuide.setState(next);
  try {
    settings().set(KEY, JSON.stringify(useGuide.getState()));
  } catch {
    // The device refuses to remember: it lasts until the page goes.
  }
}

export const nextGuide = () => {
  const { guide } = useGuide.getState();
  setGuide({ guide: GUIDES[(GUIDES.indexOf(guide) + 1) % GUIDES.length] });
};

/** Turns the guide on the photo; those that lean no way stay as they are. */
export const nextWay = () => {
  const { guide, way } = useGuide.getState();
  if (leans(guide)) setGuide({ way: (way + 1) % WAYS });
};
