import type { PhotoAction } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { savedActions } from '../../../entities/action';
import { usePhotoStore } from '../../../entities/photo';
import {
  actionFromHistory as fromHistory,
  startRecording,
  stopRecording as stop,
} from '../../../features/actions';
import { linkOf } from '../../../features/works';
import { translate } from '../../../shared/i18n';
import { cantKeep } from './action-list';
import { askPlay } from './ask';

/** Stops recording and keeps the action (`features/actions`), what it draws of the person's files by reference. */
export const stopRecording = (): Promise<PhotoAction | null> => stop(linkOf);

/** Edits of a photo's history kept as an action after the fact. */
export const actionFromHistory = (
  photoId: string,
  from: { entry: string } | { last: number },
  name: string,
): Promise<PhotoAction | null> => fromHistory(photoId, from, name, linkOf);

/** What a new action is called until the person names it. */
const nextName = async () =>
  translate('Action {count}', {
    count: (await savedActions().catch(() => [])).length + 1,
  });

/** Shows an action just kept, its name asked for, on the photos open beside the one it came from. */
async function show(photoId: string, kept: Promise<PhotoAction | null>) {
  try {
    const action = await kept;
    if (!action) {
      toast.add({ type: 'info', title: translate('No edit was recorded') });
      return;
    }
    const { tabs } = usePhotoStore.getState();
    askPlay(
      tabs.filter((id) => id !== photoId),
      { action: action.id, isNew: true },
    );
  } catch (error) {
    cantKeep(error);
  }
}

/** Starts recording what is done to a photo, for a person. */
export const recordAction = async (photoId: string) =>
  startRecording(photoId, await nextName());

/** Ends the recording and shows the action. */
export const finishRecording = (photoId: string) =>
  show(photoId, stopRecording());

/** Keeps the edits from this one of the photo's history on as an action, and shows it. */
export const keepFromHere = async (photoId: string, entry: string) =>
  show(photoId, actionFromHistory(photoId, { entry }, await nextName()));
