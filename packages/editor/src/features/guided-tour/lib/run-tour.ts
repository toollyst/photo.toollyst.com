import { type Driver, type DriveStep, driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import '../ui/tour.css';

import { usePhotoStore } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import {
  COMPACT_QUERY,
  matchesQuery,
} from '../../../shared/lib/use-media-query';

import { markTourSeen } from '../model/seen';
import { COMPACT_TOUR_STEPS, TOUR_STEPS } from '../model/steps';

const firstVisible = (selector: string) =>
  [...document.querySelectorAll(selector)].find(
    (element) => element.getClientRects().length > 0,
  );

let current: Driver | undefined;

/**
 * Walks through the windows that are on screen right now, skipping hidden
 * ones. `requireFirst` gives up unless the first step (the drop zone) shows,
 * so the automatic tour never starts over a restoring workspace.
 */
export function runTour({ requireFirst = false } = {}) {
  current?.destroy();

  const all = matchesQuery(COMPACT_QUERY) ? COMPACT_TOUR_STEPS : TOUR_STEPS;
  if (requireFirst && !firstVisible(all[0].target)) return;
  const steps: DriveStep[] = all.flatMap(
    ({ target, title, description, side }) => {
      const element = firstVisible(target);
      return element
        ? [
            {
              element,
              popover: {
                title: translate(title),
                description: translate(description),
                side,
              },
            },
          ]
        : [];
    },
  );
  if (!steps.length) return;

  markTourSeen();
  const still = matchesQuery('(prefers-reduced-motion: reduce)');
  const tour = driver({
    steps,
    animate: !still,
    smoothScroll: !still,
    showProgress: steps.length > 1,
    progressText: translate('{{current}} of {{total}}'),
    prevBtnText: translate('Back'),
    nextBtnText: translate('Next'),
    doneBtnText: translate('Done'),
    popoverClass: 'photo-tour',
    overlayOpacity: 0.5,
    stagePadding: 4,
    stageRadius: 12,
    disableActiveInteraction: true,
    onPopoverRender: (popover) => {
      popover.closeButton.setAttribute('aria-label', translate('Close tour'));
    },
    onDestroyed: () => {
      stopWatching();
      if (current === tour) current = undefined;
    },
  });

  // Get out of the way once the user acts: a dropped photo would otherwise
  // land on the overlay, and an opened photo replaces the highlighted Start.
  const onDragEnter = (event: DragEvent) => {
    if (event.dataTransfer?.types.includes('Files')) tour.destroy();
  };
  const unsubscribe = usePhotoStore.subscribe((state, prev) => {
    if (state.activeId && state.activeId !== prev.activeId) tour.destroy();
  });
  const stopWatching = () => {
    window.removeEventListener('dragenter', onDragEnter, true);
    unsubscribe();
  };
  window.addEventListener('dragenter', onDragEnter, true);

  current = tour;
  tour.drive();
}
