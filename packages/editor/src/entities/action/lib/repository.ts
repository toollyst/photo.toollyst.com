import {
  type ActionSummary,
  actionAssets,
  actionSummary,
  type PhotoAction,
  readActions,
} from '@photo/doc';

import { files } from '../../../shared/platform';

/*
 * Photoshop's Actions as this device keeps them, in its file store (the
 * platform's FileStore), as large as the disk lets them be (a brush layer's
 * strokes, a long text):
 *   actions/<id>/action.json          the action, its commands' values whole
 *   actions/<id>/about.json           its name, when it was made, its
 *                                     commands' labels, and where each asset
 *                                     they draw is: what listing it reads
 *   actions/<id>/assets/<asset>       pixels in no file of the person's (a
 *                                     LUT's table, a logo pasted)
 * The summary is written last, so an action only counts once it is whole.
 */

const ROOT = 'actions';
const dirOf = (id: string) => `${ROOT}/${id}`;
const assetOf = (id: string, asset: string) => `${dirOf(id)}/assets/${asset}`;

/** Where the pixels an action draws are found again in a file of the person's, as the works keep it. */
export type ActionLink = { ref: string };

type About = ActionSummary & {
  made: number;
  /** Each asset it draws: its link, or the type of the bytes kept with it. */
  assets: Record<string, ActionLink | { type: string }>;
};

/** An action whole, and how each asset it draws is had: a link, its pixels, or null when they are gone. */
export type KeptAction = {
  action: PhotoAction;
  keep: (asset: string) => Promise<ActionLink | Blob | null>;
};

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
  const about = (await readJson(`${dirOf(id)}/about.json`)) as Partial<About>;
  const [read] = readActions([about]);
  if (read?.id !== id) return null;
  return {
    ...actionSummary(read),
    made: typeof about.made === 'number' ? about.made : 0,
    assets: about.assets ?? {},
  };
}

async function abouts(): Promise<About[]> {
  const kept: About[] = [];
  for (const id of await files().folders(ROOT)) {
    const about = await aboutOf(id);
    if (about) kept.push(about);
  }
  return kept.sort((a, b) => a.made - b.made || a.id.localeCompare(b.id));
}

/** Every action kept on this device, in short, in the order made. */
export const savedActions = async (): Promise<ActionSummary[]> =>
  (await abouts()).map(({ made: _made, assets: _assets, ...about }) => about);

const readAction = async (id: string): Promise<PhotoAction | null> => {
  const [read] = readActions([await readJson(`${dirOf(id)}/action.json`)]);
  return read?.id === id ? read : null;
};

/** The action with this id or name (ignoring case), whole; null when none. */
export async function savedAction(
  idOrName: string,
): Promise<KeptAction | null> {
  const name = idOrName.trim().toLowerCase();
  const about = (await abouts()).find(
    (each) => each.id === idOrName || each.name.toLowerCase() === name,
  );
  const action = about && (await readAction(about.id));
  if (!action) return null;
  return {
    action,
    async keep(asset) {
      const kept = about.assets[asset];
      if (!kept) return null;
      if ('ref' in kept) return kept;
      const file = await files().read(assetOf(about.id, asset));
      return file && new Blob([file], { type: kept.type });
    },
  };
}

/** Writes an action's commands, then its summary. Throws, saying why, when the device can't. */
async function write(
  action: PhotoAction,
  about: Omit<About, keyof ActionSummary>,
) {
  const dir = dirOf(action.id);
  await files().write(`${dir}/action.json`, JSON.stringify(action));
  await files().write(
    `${dir}/about.json`,
    JSON.stringify({ ...actionSummary(action), ...about }),
  );
}

const failed = (error: unknown) =>
  new Error(`Couldn’t save the action: ${reason(error)}`);

/** When the last action was made here: two in the same millisecond keep their order. */
let lastMade = 0;

/**
 * Keeps a new action of this name with what its commands draw (`keep`:
 * where each asset is). Null when it has no commands. Throws, saying why,
 * when the device can't keep it whole; nothing half-written stays.
 */
export async function saveAction(
  name: string,
  commands: PhotoAction['commands'],
  keep: KeptAction['keep'],
): Promise<PhotoAction | null> {
  if (!commands.length) return null;
  const action: PhotoAction = {
    id: crypto.randomUUID(),
    // As long as given (Photoshop has no limit; RT-139, was cut at 80).
    name: name.trim() || 'Action',
    commands,
  };
  lastMade = Math.max(Date.now(), lastMade + 1);
  try {
    const assets: About['assets'] = {};
    for (const asset of actionAssets(action)) {
      const kept = await keep(asset);
      if (!kept) throw new Error('the photo doesn’t have a file it uses.');
      if (kept instanceof Blob) {
        await files().write(assetOf(action.id, asset), kept);
        assets[asset] = { type: kept.type };
      } else assets[asset] = kept;
    }
    await write(action, { made: lastMade, assets });
  } catch (error) {
    await files()
      .remove(dirOf(action.id))
      .catch(() => {});
    throw failed(error);
  }
  return action;
}

/**
 * An action changed by `change`, which gives null for no change. The action
 * as it is then; null when there is none by that id or nothing changed.
 * Throws, saying why, when the device can't keep it: it is as it was.
 */
export async function changeAction(
  id: string,
  change: (action: PhotoAction) => PhotoAction | null,
): Promise<PhotoAction | null> {
  const about = await aboutOf(id);
  const action = about && (await readAction(id));
  const next = action && change(action);
  if (!next || next === action) return null;
  const { made, assets } = about;
  try {
    await write(next, { made, assets });
  } catch (error) {
    await files()
      .write(`${dirOf(id)}/action.json`, JSON.stringify(action))
      .catch(() => {});
    throw failed(error);
  }
  return next;
}

/** Forgets an action. What brings it back whole; null when there was none. */
export async function removeAction(
  id: string,
): Promise<(() => Promise<void>) | null> {
  const kept = await savedAction(id);
  const about = kept && (await aboutOf(id));
  if (!kept || !about) return null;
  const pixels = await Promise.all(
    Object.keys(about.assets).map(
      async (asset) => [asset, await kept.keep(asset)] as const,
    ),
  );
  // Its bytes: the files go.
  const held = await Promise.all(
    pixels.map(async ([asset, blob]) =>
      blob instanceof Blob
        ? [[asset, new Blob([await blob.arrayBuffer()])] as const]
        : [],
    ),
  );
  await files().remove(dirOf(id));
  return async () => {
    for (const [asset, blob] of held.flat()) {
      await files().write(assetOf(id, asset), blob);
    }
    await write(kept.action, { made: about.made, assets: about.assets });
  };
}

/** The references to the person's files the actions hold; null when they can't be read. */
export async function keptActionRefs(): Promise<string[] | null> {
  try {
    return (await abouts()).flatMap(({ assets }) =>
      Object.values(assets).flatMap((kept) => ('ref' in kept ? kept.ref : [])),
    );
  } catch {
    return null;
  }
}
