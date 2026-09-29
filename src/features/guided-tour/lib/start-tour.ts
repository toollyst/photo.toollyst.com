import { useEffect } from 'react';

import { hasSeenTour } from '../model/seen';

/** Loads the tour code (driver.js and its styles) only when a tour starts. */
export function startTour() {
  void import('./run-tour').then(({ runTour }) => runTour());
}

/** Starts the tour once, on the first visit, after the page has settled. */
export function useFirstVisitTour() {
  useEffect(() => {
    if (hasSeenTour()) return;
    const timer = window.setTimeout(() => {
      void import('./run-tour').then(({ runTour }) =>
        runTour({ requireFirst: true }),
      );
    }, 1000);
    return () => window.clearTimeout(timer);
  }, []);
}
