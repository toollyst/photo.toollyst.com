import { toast } from '@photo/ui/components/toast';

import { type FlowOutcome, failureSaid } from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';

/*
 * The one way something is made of what is selected for a hand: it says
 * what it does once that takes a while, holds the window open until it is
 * done, and says why when it can't, the photo as it was.
 */

/** How long it may take before it says it is working. */
const SLOW_MS = 400;

type Said = { title: string; description?: string };

const NOTHING = msg('Nothing changed');

type Problem = Extract<
  FlowOutcome<unknown>,
  { done: false }
>['problem']['problem'];

/** Why nothing was made, for those a person can do something about. */
const WHY: Partial<Record<Problem, Said>> = {
  changed: {
    title: NOTHING,
    description: msg('The layers changed meanwhile. Try again.'),
  },
  'too-wide': {
    title: msg('That is more than half of the photo'),
    description: msg(
      'What is erased is filled from the rest of it. Remove the background, or fill it with a color.',
    ),
  },
  masked: {
    title: NOTHING,
    description: msg(
      'This layer shows by how light another one is, so a part of it can’t be hidden.',
    ),
  },
  held: {
    title: NOTHING,
    description: msg('The layer it is on is locked or hidden.'),
  },
};

const NOTHING_LEFT: Said = {
  title: NOTHING,
  description: msg('Nothing is left of what is selected.'),
};

/** Says why nothing was done. */
export const sayNotDone = ({ title, description }: Said) =>
  toast.add({
    type: 'info',
    title: translate(title),
    description: description && translate(description),
  });

/**
 * Makes it (`work`: an outcome, with what to say of it, or null when it
 * said so itself), telling what it does (`working`) once it takes a while,
 * and why it can't, `why` in its own words. True when it was made.
 */
export async function making(
  working: string,
  work: () => Promise<{
    outcome: FlowOutcome<unknown>;
    /** What was made, translated; nothing is said of what shows by itself. */
    made?: Said;
  } | null>,
  why: Partial<Record<Problem, Said>> = {},
): Promise<boolean> {
  let busy: string | null = null;
  const slow = setTimeout(() => {
    busy = toast.add({
      type: 'loading',
      title: translate(working),
      timeout: 0,
    });
  }, SLOW_MS);
  try {
    const done = await holdingLeave('bake', work);
    if (!done) return false;
    const { outcome, made } = done;
    if (!outcome.done) {
      const { problem } = outcome.problem;
      sayNotDone(why[problem] ?? WHY[problem] ?? NOTHING_LEFT);
      return false;
    }
    if (made) toast.add({ type: 'success', ...made });
    return true;
  } catch (error) {
    toast.add({
      type: 'error',
      title: translate('What is selected couldn’t be drawn.'),
      description: failureSaid(error, translate('Try again.')),
    });
    return false;
  } finally {
    clearTimeout(slow);
    if (busy) toast.close(busy);
  }
}
