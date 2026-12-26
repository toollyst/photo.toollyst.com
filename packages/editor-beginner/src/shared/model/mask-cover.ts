import { type KeyCommand, msg } from '@photo/editor';
import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

/*
 * The color a mask covers the photo in while it is changed, and so does
 * what a press would select, and what is not selected while its edge is
 * refined. The person's own on this device: no part of a photo, nor an edit.
 */

export const COVER_COLORS = [
  'red',
  'green',
  'magenta',
  'yellow',
  'cyan',
] as const;
export type CoverColor = (typeof COVER_COLORS)[number];

export const COVER_NAMES: Readonly<Record<CoverColor, string>> = {
  red: msg('Red'),
  green: msg('Green'),
  magenta: msg('Magenta'),
  yellow: msg('Yellow'),
  cyan: msg('Cyan'),
};

/** The one there is until another is picked: it stands out on the most photos. */
const FIRST: Kept = { color: 'green', strength: 50 };
/** How strong it can be, %. */
export const STRENGTH = { min: 10, max: 90 } as const;

/**
 * The keys of what shows while something is changed over the photo: a crop's
 * guides, a mask's cover. One tool is in hand at a time, so they are the
 * same keys, bound again once for both.
 */
export const OVERLAY_KEYS = {
  next: {
    id: 'crop.guide',
    what: msg('Next guide, or mask cover'),
    keys: ['o'],
  },
  way: {
    id: 'crop.guide-way',
    what: msg('Turn guide, or cover color'),
    keys: ['shift+o'],
  },
} satisfies Record<string, KeyCommand>;

type Kept = { color: CoverColor; strength: number };

const KEY = 'toollyst:mask-cover';

function kept(): Kept {
  try {
    const { color, strength } = JSON.parse(settings().get(KEY) ?? '{}');
    return {
      color: COVER_COLORS.find((each) => each === color) ?? FIRST.color,
      strength: Number.isFinite(strength)
        ? Math.min(STRENGTH.max, Math.max(STRENGTH.min, strength))
        : FIRST.strength,
    };
  } catch {
    // Storage refused: as it starts.
    return FIRST;
  }
}

export const useCover = create<Kept>(() =>
  typeof window === 'undefined' ? FIRST : kept(),
);

export function setCover(next: Partial<Kept>) {
  useCover.setState(next);
  try {
    settings().set(KEY, JSON.stringify(useCover.getState()));
  } catch {
    // The device refuses to remember: it lasts until the page goes.
  }
}

export const nextCoverColor = () => {
  const { color } = useCover.getState();
  const at = COVER_COLORS.indexOf(color);
  setCover({ color: COVER_COLORS[(at + 1) % COVER_COLORS.length] });
};

/** A color's own fill, half through as it covers. */
export const COVER_FILL: Readonly<Record<CoverColor, string>> = {
  red: 'bg-cover-red/50',
  green: 'bg-cover-green/50',
  magenta: 'bg-cover-magenta/50',
  yellow: 'bg-cover-yellow/50',
  cyan: 'bg-cover-cyan/50',
};

/** The color, as CSS has it: what is painted off the window is given it as text's. */
export const coverStyle = (color: CoverColor) => ({
  color: `var(--cover-${color})`,
});
