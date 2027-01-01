import { type Photo, useStageView, viewOf } from '@photo/editor';
import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

/*
 * As large on the screen as on paper. No browser says how large a screen
 * is, so it is measured once, with a card held against it, and kept for a
 * screen like it.
 */

const KEY = 'toollyst:screen-inch';
/** A bank card's sides, in inches (ISO/IEC 7810 ID-1). */
export const CARD = { width: 85.6 / 25.4, height: 53.98 / 25.4 };
/** What a CSS inch is meant to be, where nothing was measured. */
const CSS_INCH = 96;
/** What a photo prints at that doesn't say. */
const PPI = 300;

export const usePrintSize = create<{ asking: boolean }>(() => ({
  asking: false,
}));

const screenKey = () =>
  `${window.screen.width}x${window.screen.height}@${window.devicePixelRatio}`;

function kept(): Record<string, number> {
  try {
    const read = JSON.parse(settings().get(KEY) ?? '{}') as unknown;
    return read && typeof read === 'object'
      ? (read as Record<string, number>)
      : {};
  } catch {
    return {};
  }
}

/** CSS pixels to an inch of this screen, as it was measured; null: it wasn't. */
export function screenInch(): number | null {
  const inch = kept()[screenKey()];
  return Number.isFinite(inch) && inch > 0 ? inch : null;
}

export const startInch = () => screenInch() ?? CSS_INCH;

/** Keeps the measure, and shows the photo by it. */
export function setScreenInch(photo: Photo, inch: number) {
  try {
    settings().set(KEY, JSON.stringify({ ...kept(), [screenKey()]: inch }));
  } catch {
    // Not kept: it is asked for once more another time.
  }
  usePrintSize.setState({ asking: false });
  show(photo, inch);
}

const show = (photo: Photo, inch: number) =>
  useStageView.getState().set(photo.id, {
    ...viewOf(photo.id),
    zoom: inch / (photo.layout?.ppi ?? PPI),
  });

/** The photo as large as it prints; the first time, the screen is measured. */
export function seePrintSize(photo: Photo) {
  const inch = screenInch();
  if (inch) show(photo, inch);
  else usePrintSize.setState({ asking: true });
}

export const measureAgain = () => usePrintSize.setState({ asking: true });
