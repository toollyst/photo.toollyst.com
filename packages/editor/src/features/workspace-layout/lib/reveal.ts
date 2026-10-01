import { stepHandles, usePhotoStore } from '../../../entities/photo';
import {
  COMPACT_QUERY,
  matchesQuery,
} from '../../../shared/lib/use-media-query';
import { useLayoutStore } from '../model/store';

/*
 * Moving on to where the work continues. A phone shows one view at a time,
 * so a panel that hands over to another says so here; the panels never
 * reach each other.
 */

const isCompact = () => matchesQuery(COMPACT_QUERY);

/** Phones: back to the picture, e.g. once a layer is picked. */
export function showCanvas() {
  if (isCompact()) useLayoutStore.getState().setMobileView('canvas');
}

/** Brings up the Tools window: its tab on phones, the window if hidden. */
export function showTools() {
  const { setMobileView, showPane } = useLayoutStore.getState();
  if (isCompact()) setMobileView('tools');
  else showPane('tools');
}

/**
 * Phones: where a step just added is edited, the canvas when it has a box to
 * drag there (a logo, placed text), its settings otherwise. The step is the
 * one given, or the selected one; `null` says nothing was added.
 */
export function showNewStep(stepId?: string | null) {
  if (stepId === null || !isCompact()) return;
  const { activeId, photos } = usePhotoStore.getState();
  const photo = activeId ? photos[activeId] : undefined;
  const selection = photo?.selection;
  const id =
    stepId ?? (selection?.kind === 'step' ? selection.stepId : undefined);
  const step = id ? photo?.steps.find((s) => s.id === id) : undefined;
  useLayoutStore
    .getState()
    .setMobileView(
      step && stepHandles(step)?.type === 'transform' ? 'canvas' : 'settings',
    );
}
