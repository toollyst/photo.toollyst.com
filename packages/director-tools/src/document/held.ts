import type { HeldOwn } from '@photo/doc';
import { getTool } from '@photo/engine-tools';

/** That a photo's own layers are hidden or locked, so its values stay, and how to go on. */
export const heldSaid = (held: readonly HeldOwn[]): string =>
  `Nothing changed: ${held
    .map(
      ({ toolId, stepId, by }) =>
        `its ${getTool(toolId)?.name ?? toolId} (${stepId}) is ${by}`,
    )
    .join(', ')}. Show or unlock it first (set_hidden, layer).`;
