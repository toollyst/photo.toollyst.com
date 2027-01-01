import type {
  DevelopOn,
  PhotoDocument,
  PhotoPorts,
  SkippedCommand,
} from '@photo/doc';
import { stepAssets } from '@photo/doc';
import type { Size } from '@photo/engine';

import { addAsset, assetBlob } from '../../../entities/photo';
import type { AssetLink } from '../../../entities/work';
import { type PhotoApart, readLinkedAsset } from '../../../features/open-photo';

/** What it is made on: how the photo's light is set, its size, and the photo to look at where that is needed (`looks`). */
export type MadeOn = {
  on: DevelopOn;
  size: Size;
  look: PhotoApart | null;
};

/**
 * What is put on photos, whatever it is: one photo's edits, a preset or an
 * action. The same for what is shown before and what is kept.
 */
export type Making = {
  /** What undo calls it on an open photo. */
  label: string;
  /** Whether each photo has to be looked at for it. */
  looks: boolean;
  /** Whether it sets what a camera RAW has on its camera's data. */
  light: boolean;
  /** A photo's document with it: the very one when it changes nothing. */
  make: (
    target: PhotoDocument,
    on: MadeOn,
  ) => Promise<{ document: PhotoDocument; skipped?: SkippedCommand[] }>;
  /** Where an asset it draws is found: a file of the person's, or its pixels. */
  keep: (asset: string) => Promise<AssetLink | Blob | null>;
};

/** What of the window working something out on a photo takes. */
export type MakePorts = Pick<
  PhotoPorts,
  'measure' | 'cameraData' | 'answer' | 'pixels' | 'dust'
>;

/** The assets a document draws that aren't in the window, brought there: whoever asks holds them. */
export async function haveAssets(
  { keep }: Pick<Making, 'keep'>,
  document: PhotoDocument,
) {
  for (const id of stepAssets(document.steps)) {
    if (assetBlob(id)) continue;
    const kept = await keep(id);
    if (kept instanceof Blob) addAsset(kept, id);
    else if (kept) await readLinkedAsset(id, kept);
  }
}
