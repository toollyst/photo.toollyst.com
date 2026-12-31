import type { FocusOn } from '@photo/doc';
import { focusByHand, stepMade } from '@photo/editor';

import { placedBlur } from '../../../shared/model/stage/blur';
import { useDepthView } from '../../../shared/model/stage/depth-view';

/** Room for the stage to fetch the picture once it is made, in ms. */
const FETCH = 80;

let turns = 0;

/**
 * Focuses the blur by depth that is selected, and shows what is in focus
 * from now until the picture has it: it can take seconds.
 */
export async function pickFocus(photoId: string, on: FocusOn) {
  const step = placedBlur(photoId, 'depth');
  if (!step) return;
  turns += 1;
  const turn = turns;
  const mine = { stepId: step.id, turn };
  useDepthView.setState({ picked: mine });
  const over = () => {
    if (useDepthView.getState().picked === mine) {
      useDepthView.setState({ picked: null });
    }
  };
  try {
    const focus = await focusByHand(photoId, step.id, on);
    if (focus) {
      await stepMade(photoId, step.id);
      await new Promise((resolve) => setTimeout(resolve, FETCH));
    }
  } finally {
    over();
  }
}
