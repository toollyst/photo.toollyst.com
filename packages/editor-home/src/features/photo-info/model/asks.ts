import type { InfoChange } from '@photo/doc';
import { create } from 'zustand';

/** What a dialog of the info panel asks about; null: nothing. */
type Ask =
  /** When these were taken. */
  | { taken: readonly string[] }
  /** Where these were taken. */
  | { place: readonly string[] }
  /** What to call what is said here, to say it again. */
  | { preset: InfoChange };

export const useInfoAsk = create<{ ask: Ask | null }>()(() => ({ ask: null }));

export const askInfo = (ask: Ask | null) => useInfoAsk.setState({ ask });
