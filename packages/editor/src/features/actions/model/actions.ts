import {
  type ActionSummary,
  actionSummary,
  changeActionCommand,
  type PhotoAction,
  playAction,
  readActions,
  recordCommands,
} from '@photo/doc';
import { create } from 'zustand';

import { type HistoryEntry, usePhotoStore } from '../../../entities/photo';
import { files } from '../../../shared/platform';

/*
 * Photoshop's Actions: edits recorded by name on this device and played
 * again on other photos. Recording reads the photo's own undo steps (those
 * made since it started), so an edit undone while recording is not in it,
 * and a slider's drag is one command as it is one undo. One recording at a
 * time. No screen offers it yet.
 *
 * Kept in the device's file store (the platform's FileStore), as large as
 * the disk lets them be (a brush layer's strokes, a long text):
 *   actions/<id>/action.json  the action, its commands' values whole
 *   actions/<id>/about.json   its name, when it was made and its commands'
 *                             labels: what listing it reads
 * The summary is written last, so an action only counts once it is whole.
 */

const ROOT = 'actions';
const dirOf = (id: string) => `${ROOT}/${id}`;

/** The longest an action's name may be. */
export const MAX_ACTION_NAME = 80;

type About = ActionSummary & { made: number };

const readJson = async (path: string): Promise<unknown> => {
  const file = await files().read(path);
  if (!file) return null;
  try {
    return JSON.parse(await file.text());
  } catch {
    return null;
  }
};

const reason = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** An action's summary as kept; null when it isn't whole (or the id is no action's). */
async function aboutOf(id: string): Promise<About | null> {
  if (!/^[\w-]+$/.test(id)) return null;
  const about = await readJson(`${dirOf(id)}/about.json`);
  const [read] = readActions([about]);
  if (read?.id !== id) return null;
  const made = (about as { made?: unknown }).made;
  return { ...actionSummary(read), made: typeof made === 'number' ? made : 0 };
}

/** Every action kept on this device, in short, in the order made. */
export async function savedActions(): Promise<ActionSummary[]> {
  const kept: About[] = [];
  for (const id of await files().folders(ROOT)) {
    const about = await aboutOf(id);
    if (about) kept.push(about);
  }
  return kept
    .sort((a, b) => a.made - b.made || a.id.localeCompare(b.id))
    .map(({ made: _made, ...summary }) => summary);
}

const readAction = async (id: string): Promise<PhotoAction | null> => {
  const [read] = readActions([await readJson(`${dirOf(id)}/action.json`)]);
  return read?.id === id ? read : null;
};

/** The action with this id or name (ignoring case), whole; null when none. */
export async function savedAction(
  idOrName: string,
): Promise<PhotoAction | null> {
  const name = idOrName.trim().toLowerCase();
  const found = (await savedActions()).find(
    (action) => action.id === idOrName || action.name.toLowerCase() === name,
  );
  return found ? readAction(found.id) : null;
}

/**
 * Writes an action whole, then its summary. Throws, saying why, when the
 * device can't keep it; a new one half-written is taken away again, and a
 * changed one (`was`) is put back as it was.
 */
async function keep(
  action: PhotoAction,
  made: number,
  was: PhotoAction | null,
): Promise<void> {
  const dir = dirOf(action.id);
  try {
    await files().write(`${dir}/action.json`, JSON.stringify(action));
    const about: About = { ...actionSummary(action), made };
    await files().write(`${dir}/about.json`, JSON.stringify(about));
  } catch (error) {
    await (was
      ? files().write(`${dir}/action.json`, JSON.stringify(was))
      : files().remove(dir)
    ).catch(() => {});
    throw new Error(`Couldn’t save the action: ${reason(error)}`);
  }
}

/** When the last action was made here: two in the same millisecond keep their order. */
let lastMade = 0;

async function saveAction(
  name: string,
  commands: PhotoAction['commands'],
): Promise<PhotoAction | null> {
  if (!commands.length) return null;
  const action: PhotoAction = {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, MAX_ACTION_NAME) || 'Action',
    commands,
  };
  lastMade = Math.max(Date.now(), lastMade + 1);
  await keep(action, lastMade, null);
  return action;
}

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

/** Starts recording the edits of a photo as an action of this name; false when there is no such photo. */
export function startRecording(photoId: string, name: string): boolean {
  if (!usePhotoStore.getState().photos[photoId]) return false;
  useActionRecording.setState({
    recording: { photoId, name, before: new Set(undoSteps(photoId)) },
  });
  return true;
}

/**
 * Stops recording and keeps what it recorded as an action; null when it
 * recorded nothing. When the device can't keep it, throws saying why and
 * the recording goes on, so stopping again keeps it.
 */
export async function stopRecording(): Promise<PhotoAction | null> {
  const { recording } = useActionRecording.getState();
  if (!recording) return null;
  useActionRecording.setState({ recording: null });
  const entries = undoSteps(recording.photoId).filter(
    (entry) => !recording.before.has(entry),
  );
  try {
    return await saveAction(recording.name, recordCommands(entries));
  } catch (error) {
    // Unless another recording started meanwhile.
    if (!useActionRecording.getState().recording) {
      useActionRecording.setState({ recording });
    }
    throw error;
  }
}

/**
 * The last `count` undo steps of a photo kept as an action, after the
 * fact; null when there are none. Throws, saying why, when the device
 * can't keep it.
 */
export function actionFromHistory(
  photoId: string,
  count: number,
  name: string,
): Promise<PhotoAction | null> {
  const entries = undoSteps(photoId).slice(-Math.max(1, Math.floor(count)));
  return saveAction(name, recordCommands(entries));
}

/** An action renamed, or a command of it turned on or off or given values. */
export async function changeAction(
  id: string,
  change: {
    name?: string;
    command?: {
      index: number;
      on?: boolean;
      values?: Record<string, unknown>;
    };
  },
): Promise<PhotoAction | null> {
  const about = await aboutOf(id);
  const action = about && (await readAction(id));
  if (!action) return null;
  let next: PhotoAction | null = action;
  if (change.command) {
    const { index, ...rest } = change.command;
    next = changeActionCommand(action, index, rest);
  }
  if (next && change.name?.trim()) {
    next = { ...next, name: change.name.trim().slice(0, MAX_ACTION_NAME) };
  }
  if (!next || next === action) return null;
  await keep(next, about.made, action);
  return next;
}

/** An action forgotten; whether there was one. */
export async function removeAction(id: string): Promise<boolean> {
  if (!(await aboutOf(id))) return false;
  await files().remove(dirOf(id));
  return true;
}

/** An action played on an open photo, as one undo; what played, or null when nothing did. */
export function playOnPhoto(
  photoId: string,
  action: PhotoAction,
): { played: number; skipped: string[] } | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => playAction(photo, action)) ?? null
  );
}
