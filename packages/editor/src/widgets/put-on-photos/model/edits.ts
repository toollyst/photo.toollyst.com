import {
  type KeptDevelopPreset,
  type LeftBehind,
  leftBehind,
  type PhotoDocument,
  type SyncPart,
  stepAssets,
  syncPartsOf,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import {
  assetBlob,
  holdAssets,
  letAssetsGo,
  usePhotoStore,
} from '../../../entities/photo';
import { type AssetLink, readWorkAsset } from '../../../entities/work';
import { developPreset, linkOf, readKeptWork } from '../../../features/works';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';

/** What is put on photos: one photo's edits as they were when copied, or a preset. */
export type Edits = {
  /** What they are called: the photo's name, or the preset's. */
  name: string;
  /** The photo they are of; null: a preset's. */
  photoId: string | null;
  document: PhotoDocument;
  /** What there is in them, part by part. */
  parts: readonly SyncPart[];
  /** What of the photo doesn't go with them. */
  left: readonly LeftBehind[];
  /** Where an asset they draw is found: a file of the person's, or its pixels. */
  keep: (asset: string) => Promise<AssetLink | Blob | null>;
};

/** The edits copied last, for as long as the window is there. */
export const useCopiedEdits = create<{ edits: Edits | null }>()(() => ({
  edits: null,
}));

/** A photo's edits as they are now, open or not; null when it can't be read. */
export async function editsOf(photoId: string): Promise<Edits | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  const from = (name: string, document: PhotoDocument) => ({
    name,
    photoId,
    document,
    parts: syncPartsOf(document),
    left: leftBehind(document),
  });
  if (photo) {
    return {
      ...from(photo.name, photo),
      keep: async (asset) => (await linkOf(asset)) ?? assetBlob(asset),
    };
  }
  const kept = await readKeptWork(photoId).catch(() => null);
  if (!kept) return null;
  const { record, document } = kept;
  return {
    ...from(record.name, document),
    keep: async (asset) =>
      record.linked[asset] ?? (await readWorkAsset(photoId, asset)),
  };
}

/** The preset kept by a name; null when there is none, or it doesn't read. */
export async function editsOfPreset(name: string): Promise<Edits | null> {
  const kept = await developPreset(name);
  return kept && presetEdits(kept);
}

/** What a preset puts on photos. */
export function presetEdits({ preset, assets }: KeptDevelopPreset): Edits {
  return {
    name: preset.name,
    photoId: null,
    document: {
      steps: preset.steps,
      groups: {},
      selection: { kind: 'source' },
    } as PhotoDocument,
    parts: preset.parts,
    left: [],
    keep: async (asset) => assets[asset] ?? null,
  };
}

/** Lets go of what the edits copied before draw. */
let letGoLast = () => {};

/** Copies a photo's edits, to put on others; says so (but `quiet`), or that there are none. */
export async function copyEdits(
  photoId: string,
  quiet = false,
): Promise<boolean> {
  const edits = await editsOf(photoId);
  if (!edits?.parts.length) {
    toast.add({
      type: 'info',
      title: edits
        ? translate('There are no edits to copy')
        : translate('The photo couldn’t be read'),
    });
    return false;
  }
  // Its photo may close before they are pasted.
  letGoLast();
  const assets = stepAssets(edits.document.steps);
  const letGo = holdAssets(assets);
  letGoLast = () => {
    letGo();
    letAssetsGo(assets);
  };
  useCopiedEdits.setState({ edits });
  if (quiet) return true;
  toast.add({
    type: 'success',
    title: translate('Edits copied: {name}', {
      name: shortenMiddle(edits.name, 28),
    }),
  });
  return true;
}
