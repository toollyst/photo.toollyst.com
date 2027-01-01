import {
  actionLooks,
  actionSetsLight,
  type Edit,
  type FindPorts,
  type PhotoAction,
  type PhotoDocument,
  type Played,
  type PlayOn,
  playAction,
  playFlow,
  settleOn,
} from '@photo/doc';

import type { KeptAction } from '../../../entities/action';
import { isRawPhoto, photoLies, usePhotoStore } from '../../../entities/photo';
import type { AssetLink } from '../../../entities/work';
import { photoLensProfile } from '../../../features/lens-profile';
import { PhotoApart } from '../../../features/open-photo';
import { plainOn } from './made';
import { haveAssets, type Making } from './making';

/** What looking at a photo gives an action, its lens by what its file says. */
const portsOf = ({ id, ports, raw }: PhotoApart): FindPorts => ({
  ...ports,
  async profile() {
    const found = await photoLensProfile(id);
    return typeof found === 'string' ? null : found.profile;
  },
  lies: async () => ({ lies: await photoLies(id), raw }),
});

/** An action played on a document of a photo, looked at where it has to be. */
export const playedOn = (
  target: PhotoDocument,
  action: Pick<PhotoAction, 'commands'>,
  how: PlayOn,
  look: PhotoApart | null,
): Promise<Edit<Played> | null> =>
  look && actionLooks(action)
    ? playFlow(target, action, portsOf(look), how)
    : Promise.resolve(playAction(target, action, how));

/** An action put on photos. */
export const actionMaking = ({ action, keep }: KeptAction): Making => ({
  label: `Action ${action.name}`,
  looks: actionLooks(action),
  light: actionSetsLight(action),
  // As it was linked when it was kept (`stopRecording`'s `linkOf`).
  keep: keep as (asset: string) => Promise<AssetLink | Blob | null>,
  async make(target, { on, size, look }) {
    const edit = await playedOn(target, action, { on, size }, look);
    return edit
      ? { document: settleOn(target, edit, size), skipped: edit.result.skipped }
      : { document: target, skipped: allSkipped(action) };
  },
});

/** Every command that is on: none of them had anything to change. */
const allSkipped = ({ commands }: Pick<PhotoAction, 'commands'>) =>
  commands
    .filter(({ on }) => on)
    .map(({ label, pixels }) => ({
      label,
      why: pixels ? ('pixels' as const) : ('missing' as const),
    }));

/**
 * An action played on a version of an open photo (what an agent has drafted
 * of it), as one edit to be handed over; null when nothing of it plays.
 */
export async function playActionOnPhoto(
  photoId: string,
  document: PhotoDocument,
  kept: KeptAction,
): Promise<Edit<Played> | null> {
  const making = actionMaking(kept);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const needs = making.looks || (making.light && isRawPhoto(photoId));
  const look = needs ? await PhotoApart.open(photoId) : null;
  try {
    const on = look && making.light ? await look.light() : plainOn(document);
    const how = { on, size: photo.source };
    const edit = await playedOn(document, kept.action, how, look);
    if (edit) await haveAssets(making, { ...document, steps: edit.steps });
    return edit;
  } finally {
    look?.close();
  }
}
