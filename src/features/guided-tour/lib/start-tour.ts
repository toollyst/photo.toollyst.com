import { useEffect } from 'react';

import { hasSeenTour } from '../model/seen';

/** Loads the tour code (driver.js and its styles) only when a tour starts. */
export function startTour() {
  void import('./run-tour').then(({ runTour }) => runTour());
}

/**
 * Starts the tour once, on the first visit, after the page has settled.
 * `when` says whether the windows it points at are showing now.
 */
export function useFirstVisitTour(when: () => boolean = () => true) {
  useEffect(() => {
    if (hasSeenTour()) return;
    const timer = window.setTimeout(() => {
      if (!when()) return;
      void import('./run-tour').then(({ runTour }) =>
        runTour({ requireFirst: true }),
      );
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [when]);
}
