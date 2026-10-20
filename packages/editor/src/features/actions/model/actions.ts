import {
  changeActionCommand,
  type PhotoAction,
  playAction,
  readActions,
  recordCommands,
} from '@photo/doc';
import { create } from 'zustand';

import { type HistoryEntry, usePhotoStore } from '../../../entities/photo';
import { settings } from '../../../shared/platform';

/*
 * Photoshop's Actions: edits recorded by name on this device and played
 * again on other photos. Recording reads the photo's own undo steps (those
 * made since it started), so an edit undone while recording is not in it,
 * and a slider's drag is one command as it is one undo. One recording at a
 * time. No screen offers it yet.
 */

const KEY = 'toollyst:actions';

/** The longest an action's name may be. */
export const MAX_ACTION_NAME = 80;

/** Every action kept on this device, in the order made. */
export function savedActions(): PhotoAction[] {
  try {
    return readActions(JSON.parse(settings().get(KEY) ?? '[]'));
  } catch {
    return [];
  }
}

function keep(actions: PhotoAction[]): boolean {
  try {
    settings().set(KEY, JSON.stringify(actions));
    return true;
  } catch {
    return false;
  }
}

/** The action with this id or name (ignoring case); null when none. */
export function savedAction(idOrName: string): PhotoAction | null {
  const name = idOrName.trim().toLowerCase();
  return (
    savedActions().find(
      (action) => action.id === idOrName || action.name.toLowerCase() === name,
    ) ?? null
  );
}

function saveAction(
  name: string,
  commands: PhotoAction['commands'],
): PhotoAction | null {
  if (!commands.length) return null;
  const action: PhotoAction = {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, MAX_ACTION_NAME) || 'Action',
    commands,
  };
  return keep([...savedActions(), action]) ? action : null;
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
 * recorded nothing (or the device keeps nothing).
 */
export function stopRecording(): PhotoAction | null {
  const { recording } = useActionRecording.getState();
  if (!recording) return null;
  useActionRecording.setState({ recording: null });
  const entries = undoSteps(recording.photoId).filter(
    (entry) => !recording.before.has(entry),
  );
  return saveAction(recording.name, recordCommands(entries));
}

/** The last `count` undo steps of a photo kept as an action, after the fact. */
export function actionFromHistory(
  photoId: string,
  count: number,
  name: string,
): PhotoAction | null {
  const entries = undoSteps(photoId).slice(-Math.max(1, Math.floor(count)));
  return saveAction(name, recordCommands(entries));
}

/** An action renamed, or a command of it turned on or off or given values. */
export function changeAction(
  id: string,
  change: {
    name?: string;
    command?: {
      index: number;
      on?: boolean;
      values?: Record<string, unknown>;
    };
  },
): PhotoAction | null {
  const actions = savedActions();
  const action = actions.find((each) => each.id === id);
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
  const changed = next;
  return keep(actions.map((each) => (each.id === id ? changed : each)))
    ? changed
    : null;
}

/** An action forgotten; whether there was one. */
export function removeAction(id: string): boolean {
  const actions = savedActions();
  const left = actions.filter((action) => action.id !== id);
  return left.length !== actions.length && keep(left);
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
