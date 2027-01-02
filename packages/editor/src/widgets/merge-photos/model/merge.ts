import {
  infoOfAll,
  type Merged,
  type MergeKind,
  type MergeSettings,
  mergedName,
  NO_INFO,
} from '@photo/doc';
import { type HowFar, renderEngine, type Size } from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';
import { useWorksStore } from '../../../entities/work';
import { putMadePhoto } from '../../../features/works';
import {
  holdShots,
  judge,
  mergeHeld,
  NOT_JUDGED,
  type NotMerged,
  type Shot,
  shotsOf,
} from './shots';

/*
 * Several photos merged into a new one, at their own size: its pixels are
 * the app's, kept whole with its work, with what it was made of and how.
 * The photos it is of stay as they are, and closed ones closed.
 */

/** A photo's name, open or kept; nothing when there is no such photo. */
export const nameOf = (id: string): string =>
  usePhotoStore.getState().photos[id]?.name ??
  useWorksStore.getState().works?.find((work) => work.id === id)?.name ??
  '';

export type MergeHow = {
  signal?: AbortSignal;
  /** How far reading them is, and then the merge. */
  onRead?: (done: number, total: number) => void;
  onFar?: (how: HowFar) => void;
};

/** What is asked: `kind` left out is what they look to have been taken for, `reference` the one that kind says. */
export type MergeAsked = {
  kind?: MergeKind;
  settings: MergeSettings;
  reference?: string | null;
};

export type MergedPhoto = {
  id: string;
  name: string;
  size: Size;
  merged: Merged;
  /** Those not in it: they couldn't be read, or lie nowhere on the others. */
  leftOut: NotMerged[];
};

/** The new photo's pixels as a file, and what it is of. */
async function made(
  shots: readonly Shot[],
  asked: MergeAsked,
  { signal, onRead, onFar }: MergeHow,
) {
  const { held, unread } = await holdShots(shots, {
    signal,
    onDone: (done) => onRead?.(done, shots.length),
  });
  const letGo = () => {
    for (const shot of held.splice(0)) shot.letGo();
  };
  try {
    const isSaid =
      asked.kind &&
      asked.kind !== 'hdr-panorama' &&
      held.some(({ id }) => id === asked.reference);
    const judged = isSaid || held.length < 2 ? null : await judge(held);
    const kind = asked.kind ?? judged?.kind ?? 'stack';
    const { settings, reference = null } = asked;
    const merge = await mergeHeld(
      held,
      judged ?? NOT_JUDGED,
      { kind, settings, reference },
      { signal, onFar },
    );
    try {
      // Nothing reads them any more, and what is made is written next.
      letGo();
      const blob = await renderEngine.export(merge.key, 'source', 'image/png');
      signal?.throwIfAborted();
      return {
        blob,
        kind,
        reference: merge.reference,
        leftOut: [...unread, ...merge.leftOut],
      };
    } finally {
      merge.letGo();
    }
  } finally {
    letGo();
  }
}

/**
 * Merges photos (open, or works on Home) into a new one, which is put
 * where the person is. Throws, saying why, when they can't be merged, and
 * once it is stopped: nothing is made then.
 */
export async function mergePhotos(
  ids: readonly string[],
  asked: MergeAsked,
  how: MergeHow = {},
): Promise<MergedPhoto> {
  const { shots, unread } = await shotsOf(ids, nameOf);
  const { blob, kind, reference, leftOut } = await made(shots, asked, how);
  const lost = [...unread, ...leftOut];
  const isIn = ({ id }: Shot) => !lost.some((each) => each.id === id);
  const merged: Merged = {
    kind,
    settings: asked.settings,
    of: shots.map(({ id }) => id),
    reference: reference.id,
  };
  const info = infoOfAll(shots.filter(isIn).map((shot) => shot.info));
  const photo = await putMadePhoto({
    blob,
    name: mergedName(reference.name, kind),
    merged,
    file: reference.file,
    // Stars and flags are said of a photo once it is seen.
    info: { ...(info ?? NO_INFO), rating: 0, flag: null },
  });
  return { ...photo, merged, leftOut: lost };
}
