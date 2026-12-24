import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

/** Under this many px of height the strip would take the photo's room. */
export const LOW = 700;

const KEY = 'toollyst:photo-strip';

const kept = () => {
  try {
    return settings().get(KEY) === 'folded';
  } catch {
    // Storage refused: open, as it starts.
    return false;
  }
};

/** Whether the person folded the open photos' strip, kept on this device. */
export const useStrip = create<{ folded: boolean }>(() => ({
  folded: typeof window !== 'undefined' && kept(),
}));

export function foldStrip(folded: boolean) {
  useStrip.setState({ folded });
  try {
    settings().set(KEY, folded ? 'folded' : 'open');
  } catch {
    // It lasts until the page goes.
  }
}
