import { documentAssets } from './bake';
import type { PhotoDocument } from './document';
import type { Edit } from './edit';
import { readDocument, type SavedDocument, savedDocument } from './version';

/*
 * Snapshots, as Lightroom's: a named moment of a photo's document (its
 * layers and their values) the person can go back to. Going back is one
 * edit, so one undo takes it back again. Kept with the photo's work and in
 * its project file, each with its document's version, so old ones migrate
 * as documents do.
 */

export type Snapshot = {
  id: string;
  name: string;
  /** When it was taken, in ms since 1970. */
  at: number;
  /** The layers as they were; the selection and area are not part of it. */
  document: PhotoDocument;
};

/** A snapshot as kept: its document with its version. */
export type SavedSnapshot = Omit<Snapshot, 'document'> & {
  document: SavedDocument;
};

export const MAX_SNAPSHOTS = 50;
export const MAX_SNAPSHOT_NAME = 80;

const nameOf = (name: string) =>
  name.replace(/\s+/g, ' ').trim().slice(0, MAX_SNAPSHOT_NAME) || 'Snapshot';

/** "Snapshot 3": the first name not taken. */
export function nextSnapshotName(snapshots: readonly Snapshot[]): string {
  const taken = new Set(snapshots.map((each) => each.name));
  let n = snapshots.length + 1;
  while (taken.has(`Snapshot ${n}`)) n += 1;
  return `Snapshot ${n}`;
}

/** The document as it is now, kept under a name. */
export function takeSnapshot(
  document: PhotoDocument,
  name: string,
  at: number,
  id: string = crypto.randomUUID(),
): Snapshot {
  const { steps, groups } = structuredClone(document);
  return {
    id,
    name: nameOf(name),
    at,
    document: { steps, groups, selection: { kind: 'output' } },
  };
}

/** Snapshots with another added last (the oldest go past the most kept). */
export const withSnapshot = (
  snapshots: readonly Snapshot[],
  snapshot: Snapshot,
): Snapshot[] => [...snapshots, snapshot].slice(-MAX_SNAPSHOTS);

/** Renames one; null when there is no such snapshot. */
export function renameSnapshot(
  snapshots: readonly Snapshot[],
  id: string,
  name: string,
): Snapshot[] | null {
  if (!snapshots.some((each) => each.id === id)) return null;
  return snapshots.map((each) =>
    each.id === id ? { ...each, name: nameOf(name) } : each,
  );
}

/** Takes one away; null when there is no such snapshot. */
export function removeSnapshot(
  snapshots: readonly Snapshot[],
  id: string,
): Snapshot[] | null {
  if (!snapshots.some((each) => each.id === id)) return null;
  return snapshots.filter((each) => each.id !== id);
}

/**
 * Goes back to a snapshot: the photo's layers become the snapshot's, as one
 * edit (one undo). What is selected stays when it is still there. Null when
 * the layers are the snapshot's already.
 */
export function restoreSnapshot(
  photo: PhotoDocument,
  snapshot: Snapshot,
): Edit | null {
  const { steps, groups } = structuredClone(snapshot.document);
  if (
    JSON.stringify(steps) === JSON.stringify(photo.steps) &&
    JSON.stringify(groups) === JSON.stringify(photo.groups)
  ) {
    return null;
  }
  return {
    label: `Go back to ${snapshot.name}`,
    steps,
    groups,
    selection: photo.selection,
    result: undefined,
  };
}

/** The assets the snapshots' layers draw: kept with the work while they are. */
export const snapshotAssets = (snapshots: readonly Snapshot[]): string[] => [
  ...new Set(snapshots.flatMap((each) => documentAssets(each.document))),
];

/** Snapshots as kept: each document with this version. */
export const savedSnapshots = (
  snapshots: readonly Snapshot[],
): SavedSnapshot[] =>
  snapshots.map((each) => ({
    ...each,
    document: savedDocument(each.document),
  }));

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Kept snapshots read back, their documents migrated to this version.
 * Damaged ones are left out; one from a newer version of the app throws, as
 * its document would.
 */
export function readSnapshots(raw: unknown): Snapshot[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((each): Snapshot[] => {
    if (!isObject(each) || typeof each.id !== 'string' || !each.id) return [];
    let document: PhotoDocument;
    try {
      document = readDocument(each.document);
    } catch (error) {
      if (error instanceof Error && /newer version/.test(error.message)) {
        throw error;
      }
      return [];
    }
    return [
      {
        id: each.id,
        name: nameOf(typeof each.name === 'string' ? each.name : ''),
        at: typeof each.at === 'number' ? each.at : 0,
        document: { ...document, selection: { kind: 'output' } },
      },
    ];
  });
}
