import { create } from 'zustand';

import { usePhotoStore } from '../../../entities/photo';

type SamplesStore = {
  /** The Samples tab is in the tab strip. */
  tab: boolean;
  /** The Samples tab is the one showing (while no photo tab is active). */
  open: boolean;
};

/** View state for this browser tab only: never saved. */
export const useSamplesStore = create<SamplesStore>(() => ({
  tab: true,
  open: false,
}));

/** Shows the Samples tab, bringing it back if it was closed. */
export function showSamples() {
  useSamplesStore.setState({ tab: true, open: true });
  usePhotoStore.getState().showStart();
}

/** Leaves Samples for the Start page, keeping its tab. */
export function leaveSamples() {
  useSamplesStore.setState({ open: false });
}

/** Removes the Samples tab. Start takes its place if it was showing. */
export function closeSamples() {
  useSamplesStore.setState({ tab: false, open: false });
}
