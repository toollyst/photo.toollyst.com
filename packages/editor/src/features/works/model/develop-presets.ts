import {
  type DevelopPreset,
  type DevelopPresetEntry,
  developPresetAssets,
  developPresetOf,
  type KeptDevelopPreset,
  PRESET_PARTS,
  readDevelopPreset,
  type SyncPart,
} from '@photo/doc';

import { assetBlob, usePhotoStore } from '../../../entities/photo';
import { files } from '../../../shared/platform';

/*
 * Lightroom's develop presets, the person's own: chosen parts of a photo's
 * settings kept on this device by name, put on photos by the edits' dialog
 * (`widgets/put-on-photos`). A preset keeps the files its settings name (a
 * LUT's table), so it is whole once the photo it was made from has let them
 * go.
 *
 * Kept in the device's file store (the platform's FileStore), as large as
 * the disk lets them be (retouching strokes, brushed masks):
 *   develop-presets/index.json         each preset in short (name, group,
 *                                      parts, the assets it names) and
 *                                      each kept file's type: what
 *                                      listing reads
 *   develop-presets/presets/<id>.json  a preset whole, read when it is
 *                                      put on
 *   develop-presets/assets/<id>        a file its settings name, the
 *                                      bytes as the photo had them, under
 *                                      the asset's own id
 * The index is written last, so a preset only counts once it is whole and
 * its files are there; a file no preset names any more is let go.
 */

// Not `library/`: that is the works' and goes with them when Recent is
// turned off.
const ROOT = 'develop-presets';
const INDEX = `${ROOT}/index.json`;
const presetPath = (id: string) => `${ROOT}/presets/${id}.json`;
const assetPath = (id: string) => `${ROOT}/assets/${id}`;
const ID = /^[\w-]+$/;

/** A preset in the index: where it is kept, and the assets it names. */
type Entry = DevelopPresetEntry & { id: string; assets?: string[] };

type Index = { presets: Entry[]; files: Record<string, { type: string }> };

const reason = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const text = (value: unknown): value is string => typeof value === 'string';

const entryOf = (value: unknown): Entry | null => {
  if (!value || typeof value !== 'object') return null;
  const { id, name, group, parts, assets } = value as Record<string, unknown>;
  if (!text(id) || !ID.test(id) || !text(name) || !name.trim()) return null;
  const chosen = Array.isArray(parts)
    ? PRESET_PARTS.filter((part) => parts.includes(part))
    : [];
  if (!chosen.length) return null;
  const named = Array.isArray(assets)
    ? assets.filter((each): each is string => text(each) && ID.test(each))
    : [];
  return {
    id,
    name,
    ...(text(group) && group.trim() ? { group } : {}),
    parts: chosen,
    ...(named.length ? { assets: named } : {}),
  };
};

async function readJson(path: string): Promise<unknown> {
  const file = await files().read(path);
  if (!file) return null;
  try {
    return JSON.parse(await file.text());
  } catch {
    return null;
  }
}

async function readIndex(): Promise<Index> {
  const kept = (await readJson(INDEX)) as Record<string, unknown> | null;
  const presets = Array.isArray(kept?.presets)
    ? kept.presets.flatMap((each) => entryOf(each) ?? [])
    : [];
  const given = (kept?.files ?? {}) as Record<string, unknown>;
  const types = Object.entries(given).flatMap(([id, each]) => {
    const type = (each as { type?: unknown } | null)?.type;
    return ID.test(id) && text(type) ? [[id, { type }] as const] : [];
  });
  return { presets, files: Object.fromEntries(types) };
}

/** The entry by this name, ignoring case. */
const named = (presets: readonly Entry[], name: string) => {
  const key = name.trim().toLowerCase();
  return presets.find((entry) => entry.name.toLowerCase() === key) ?? null;
};

/** One change of the presets at a time, each on the one before it. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => {});
  return run;
}

/** The files the presets name, only those. */
const namedBy = (presets: readonly Entry[], kept: Index['files']) => {
  const ids = new Set(presets.flatMap((entry) => entry.assets ?? []));
  return Object.fromEntries(Object.entries(kept).filter(([id]) => ids.has(id)));
};

/** Files no preset names any more, let go after the index says so. */
async function letGo(before: Index['files'], after: Index['files']) {
  for (const id of Object.keys(before)) {
    if (!after[id])
      await files()
        .remove(assetPath(id))
        .catch(() => {});
  }
}

/** The presets kept on this device in short, in the order they were made. */
export async function developPresets(): Promise<DevelopPresetEntry[]> {
  return (await readIndex()).presets.map(({ name, group, parts }) => ({
    name,
    ...(group ? { group } : {}),
    parts,
  }));
}

/**
 * The preset with this name (ignoring case) whole, with the files its
 * settings name; null when there is none or it doesn't read.
 */
export async function developPreset(
  name: string,
): Promise<KeptDevelopPreset | null> {
  const index = await readIndex();
  const entry = named(index.presets, name);
  const preset =
    entry && readDevelopPreset(await readJson(presetPath(entry.id)));
  if (!entry || !preset) return null;
  const assets: Record<string, Blob> = {};
  for (const id of entry.assets ?? []) {
    const kept = index.files[id];
    const file = kept && (await files().read(assetPath(id)));
    if (kept && file) assets[id] = new Blob([file], { type: kept.type });
  }
  // The index has what it is called now.
  return { preset: { ...preset, name: entry.name }, assets };
}

/**
 * Keeps a preset with the files its settings name (found by `keep`; the open
 * photos' own when none), in place of one by that name. Throws, saying why, when it
 * can't keep it all, and keeps the presets as they were.
 */
export function keepDevelopPreset(
  preset: DevelopPreset,
  keep: (asset: string) => Promise<Blob | null> = async (id) => assetBlob(id),
): Promise<DevelopPreset> {
  const failed = (why: string) => new Error(`Couldn’t save the preset: ${why}`);
  return inTurn(async () => {
    const index = await readIndex();
    const assets = developPresetAssets(preset);
    const fresh: [string, Blob][] = [];
    for (const id of assets) {
      if (index.files[id]) continue;
      const blob = ID.test(id) ? await keep(id) : null;
      if (!blob) {
        throw failed(
          `the photo doesn’t have the file ${id} that a setting uses.`,
        );
      }
      fresh.push([id, blob]);
    }
    const was = named(index.presets, preset.name);
    // A new file each time: the one it replaces stays whole until the
    // index no longer names it.
    const id = crypto.randomUUID();
    const presets = [
      ...index.presets.filter((entry) => entry !== was),
      {
        id,
        name: preset.name,
        ...(preset.group ? { group: preset.group } : {}),
        parts: preset.parts,
        ...(assets.length ? { assets } : {}),
      },
    ];
    const kept: Index['files'] = { ...index.files };
    for (const [asset, blob] of fresh) kept[asset] = { type: blob.type };
    const next: Index = { presets, files: namedBy(presets, kept) };
    try {
      for (const [asset, blob] of fresh) {
        await files().write(assetPath(asset), blob);
      }
      await files().write(presetPath(id), JSON.stringify(preset));
      await files().write(INDEX, JSON.stringify(next));
    } catch (error) {
      for (const [asset] of fresh) {
        await files()
          .remove(assetPath(asset))
          .catch(() => {});
      }
      await files()
        .remove(presetPath(id))
        .catch(() => {});
      throw failed(reason(error));
    }
    if (was) {
      await files()
        .remove(presetPath(was.id))
        .catch(() => {});
    }
    await letGo(index.files, next.files);
    return preset;
  });
}

/**
 * Keeps an open photo's settings of `parts` (every part it has when left
 * out) as a preset by `name`, in place of one by that name. The preset;
 * null without a photo, a name or a part. Throws, saying why, when the
 * device can't keep it.
 */
export async function saveDevelopPreset(
  photoId: string,
  input: { name: string; parts?: SyncPart[]; group?: string },
): Promise<DevelopPreset | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  const preset = photo ? developPresetOf(photo, input) : null;
  return preset ? keepDevelopPreset(preset) : null;
}

/**
 * Forgets a preset; false when there is none by that name. Throws, saying
 * why, when the device can't change them.
 */
export function removeDevelopPreset(name: string): Promise<boolean> {
  return inTurn(async () => {
    const index = await readIndex();
    const gone = named(index.presets, name);
    if (!gone) return false;
    const presets = index.presets.filter((entry) => entry !== gone);
    const next: Index = { presets, files: namedBy(presets, index.files) };
    try {
      await files().write(INDEX, JSON.stringify(next));
    } catch (error) {
      throw new Error(`Couldn’t change the presets: ${reason(error)}`);
    }
    await files()
      .remove(presetPath(gone.id))
      .catch(() => {});
    await letGo(index.files, next.files);
    return true;
  });
}

/** Calls a preset otherwise; false when another is called so, or there is none by the name. */
export function renameDevelopPreset(
  name: string,
  next: string,
): Promise<boolean> {
  return inTurn(async () => {
    const clean = next.trim();
    const index = await readIndex();
    const entry = named(index.presets, name);
    const taken = named(index.presets, clean);
    if (!entry || !clean || (taken && taken !== entry)) return false;
    const presets = index.presets.map((each) =>
      each === entry ? { ...each, name: clean } : each,
    );
    try {
      await files().write(INDEX, JSON.stringify({ ...index, presets }));
    } catch (error) {
      throw new Error(`Couldn’t change the presets: ${reason(error)}`);
    }
    return true;
  });
}
