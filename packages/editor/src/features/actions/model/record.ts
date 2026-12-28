import { type PhotoAction, recordCommands } from '@photo/doc';
import { create } from 'zustand';

import { type KeptAction, saveAction } from '../../../entities/action';
import {
  assetBlob,
  assetOrigin,
  type HistoryEntry,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * Edits recorded as an action. Recording reads the photo's own undo steps
 * (those made since it started), so an edit undone while recording is not in
 * it, and a slider's drag is one command as it is one undo. One recording at
 * a time.
 */

type Recording = {
  photoId: string;
  name: string;
  /** The photo's undo steps when it started: not part of it. */
  before: ReadonlySet<HistoryEntry>;
};

export const useActionRecording = create<{ recording: Recording | null }>(
  () => ({ recording: null }),
);

const undoSteps = (photoId: string) =>
  usePhotoStore.getState().undoStack[photoId] ?? [];

/** Starts recording the edits of a photo, for an action by `name`; false when there is no such photo. */
export function startRecording(photoId: string, name = ''): boolean {
  if (!usePhotoStore.getState().photos[photoId]) return false;
  useActionRecording.setState({
    recording: { photoId, name, before: new Set(undoSteps(photoId)) },
  });
  return true;
}

/** Ends it, keeping nothing. */
export const dropRecording = () =>
  useActionRecording.setState({ recording: null });

const isRecorded = ({ before }: Recording) => {
  // One changed since by what merged into it isn't the one it was.
  const ids = new Set([...before].map(({ id }) => id));
  return ({ id }: HistoryEntry) => !ids.has(id);
};

/** How many edits are in what is recorded so far. */
export const useRecordedCount = () => {
  const recording = useActionRecording((s) => s.recording);
  return usePhotoStore((s) =>
    recording
      ? (s.undoStack[recording.photoId] ?? []).filter(isRecorded(recording))
          .length
      : 0,
  );
};

/** Whether an asset was brought to a photo from a file or by a paste, not made of its pixels. */
const isBrought = (id: string) => {
  const origin = assetOrigin(id);
  return !!origin && origin.part.kind !== 'raw';
};

function save(
  photoId: string,
  name: string,
  entries: readonly HistoryEntry[],
  linkOf: KeptAction['keep'],
): Promise<PhotoAction | null> {
  const size = usePhotoStore.getState().photos[photoId]?.source;
  return saveAction(
    name,
    recordCommands(entries, { size, isBrought }),
    async (asset) => (await linkOf(asset)) ?? assetBlob(asset),
  );
}

/**
 * Stops recording and keeps what it recorded as an action; null
 * when it recorded nothing. When the device can't keep it, throws saying why
 * and the recording goes on, so stopping again keeps it. `linkOf`: where an
 * asset is in a file of the person's (the works').
 */
export async function stopRecording(
  linkOf: KeptAction['keep'],
): Promise<PhotoAction | null> {
  const { recording } = useActionRecording.getState();
  if (!recording) return null;
  const { photoId, name } = recording;
  const entries = undoSteps(photoId).filter(isRecorded(recording));
  dropRecording();
  try {
    return await save(photoId, name, entries, linkOf);
  } catch (error) {
    // Unless another recording started meanwhile.
    if (!useActionRecording.getState().recording) {
      useActionRecording.setState({ recording });
    }
    throw error;
  }
}

/**
 * The edits of a photo from `from` on (its undo step, or how many of the
 * last) kept as an action, after the fact; null when there are none. Throws,
 * saying why, when the device can't keep it.
 */
export function actionFromHistory(
  photoId: string,
  from: { entry: string } | { last: number },
  name: string,
  linkOf: KeptAction['keep'],
): Promise<PhotoAction | null> {
  const all = undoSteps(photoId);
  const start =
    'entry' in from
      ? all.findIndex(({ id }) => id === from.entry)
      : Math.max(0, all.length - Math.max(1, Math.floor(from.last)));
  return save(photoId, name, start < 0 ? [] : all.slice(start), linkOf);
}
