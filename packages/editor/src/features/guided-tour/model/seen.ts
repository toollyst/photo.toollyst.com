/** Set once the tour has shown, so it starts by itself only on the first visit. */
export const TOUR_STORAGE_KEY = 'toollyst:tour';

export function hasSeenTour(): boolean {
  try {
    return localStorage.getItem(TOUR_STORAGE_KEY) !== null;
  } catch {
    // Storage blocked: better to skip the tour than to show it on every visit.
    return true;
  }
}

export function markTourSeen() {
  try {
    localStorage.setItem(TOUR_STORAGE_KEY, 'seen');
  } catch {
    // Storage full or blocked: nothing to remember it in.
  }
}
