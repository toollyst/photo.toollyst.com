import {
  readOpfsFile,
  removeOpfsEntry,
  writeOpfsFile,
} from '../../../shared/lib/opfs';

/*
 * The workspace around the photos: which photos are open as tabs, which one is
 * active and the order of the Photos list. Saved next to the photos while
 * history is on, so a return visit reopens the workspace as it was. Each
 * photo's selected step is saved with the photo itself.
 */

const FILE = 'history/workspace.json';

export type SavedWorkspace = {
  order: string[];
  tabs: string[];
  activeId: string | null;
};

export async function saveWorkspace(workspace: SavedWorkspace): Promise<void> {
  await writeOpfsFile(FILE, JSON.stringify({ version: 1, ...workspace }));
}

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === 'string');

export async function loadWorkspace(): Promise<SavedWorkspace | null> {
  const file = await readOpfsFile(FILE);
  if (!file) return null;
  try {
    const data = JSON.parse(await file.text());
    if (!isIdList(data.order) || !isIdList(data.tabs)) return null;
    return {
      order: data.order,
      tabs: data.tabs,
      activeId: typeof data.activeId === 'string' ? data.activeId : null,
    };
  } catch {
    return null;
  }
}

export async function deleteWorkspace(): Promise<void> {
  await removeOpfsEntry(FILE);
}
