import type { ActionSummary, PhotoAction } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import {
  changeAction,
  removeAction,
  savedActions,
} from '../../../entities/action';
import { translate } from '../../../shared/i18n';

/** The actions kept on this device, as the dialog lists them; null: not read yet. */
export const useActions = create<{
  actions: readonly ActionSummary[] | null;
}>()(() => ({ actions: null }));

export async function loadActions() {
  useActions.setState({ actions: await savedActions().catch(() => []) });
}

/** Says that the device couldn't keep an action, and why. */
export const cantKeep = (error: unknown) => {
  const said = error instanceof Error ? error.message : '';
  toast.add({
    type: 'error',
    title: translate('Couldn’t save the action'),
    // Its own words say that it couldn't: only why.
    description:
      translate(said.replace('Couldn’t save the action: ', '')) || undefined,
  });
};

const SETTLE_MS = 300;

/**
 * An action being changed: what the person sees is it at once, and the
 * device has it once a value stops moving (`flush`: now).
 */
export class ActionDraft {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waits: PhotoAction | null = null;
  private writing: Promise<unknown> = Promise.resolve();

  set(action: PhotoAction) {
    this.waits = action;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), SETTLE_MS);
  }

  /** Writes what waits; done when all is on the device. */
  flush(): Promise<unknown> {
    clearTimeout(this.timer);
    const { waits } = this;
    this.waits = null;
    if (waits) {
      this.writing = this.writing
        .then(() => changeAction(waits.id, () => waits))
        .then(loadActions)
        .catch(cantKeep);
    }
    return this.writing;
  }
}

/** Gives an action that isn't the one being changed another name. */
export const renameAction = (id: string, name: string) =>
  changeAction(id, (action) => ({ ...action, name }))
    .then(loadActions)
    .catch(cantKeep);

/** Takes an action away; what brings it back, or null when it can't be taken. */
export async function takeAction(
  id: string,
): Promise<(() => Promise<void>) | null> {
  try {
    const bring = await removeAction(id);
    await loadActions();
    return (
      bring &&
      (async () => {
        await bring().catch(cantKeep);
        await loadActions();
      })
    );
  } catch (error) {
    cantKeep(error);
    return null;
  }
}
