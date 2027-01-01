import { chained, isStepOn, placePicture, stepZone } from '@photo/doc';
import { renderEngine } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  addAsset,
  holdFinished,
  type Photo,
  photoOrigin,
  setAssetOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import {
  finishedPhoto,
  openClearPhoto,
  showPhoto,
} from '../../../features/open-photo';
import { translate } from '../../../shared/i18n';
import { shortenMiddle, stripExtension } from '../../../shared/lib/format';
import { isSupportedImage } from '../../../shared/lib/image';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { nameOf } from './merge';
import { leftOutWords } from './run';
import { type NotMerged, type Shot, shotsOf } from './shots';

/*
 * Several photos as the layers of a new one (Photoshop's Load Files into
 * Stack): each on a layer by its name, pixel for pixel, in the middle of a
 * canvas that holds the largest. The first is on top.
 */

/** The person's file a photo is, when nothing was done to it that a browser can't read from there: read from it again, no copy kept. */
function untouched(photo: Photo): File | null {
  const { blob } = photo.source;
  const changed = photo.steps.some(
    (step) => stepZone(step) !== 'export' && isStepOn(photo, step),
  );
  const origin = photoOrigin(photo.id);
  return !changed &&
    blob instanceof File &&
    isSupportedImage(blob) &&
    (!origin || origin.kind === 'file')
    ? blob
    : null;
}

/** A photo's finished picture as an asset. */
async function pictureOf({ id }: Shot): Promise<string> {
  const { photo, finished, close } = await finishedPhoto(id);
  try {
    const file = untouched(photo);
    if (file) {
      const asset = addAsset(file);
      setAssetOrigin(asset, { file, part: { kind: 'whole' } });
      return asset;
    }
    const held = await holdFinished(finished, { rest: true });
    try {
      return addAsset(
        await renderEngine.export(held.key, 'source', 'image/png'),
      );
    } finally {
      held.letGo();
    }
  } finally {
    close();
  }
}

export type Stacked = {
  id: string;
  name: string;
  /** The layers, the first photo's first. */
  layerIds: string[];
  leftOut: NotMerged[];
};

/** Puts photos (open, or works on Home) on the layers of a new one. Throws, saying why, when none of them can be read. */
export async function stackAsLayers(
  ids: readonly string[],
  onDone?: (done: number, total: number) => void,
): Promise<Stacked> {
  const { shots, unread: leftOut } = await shotsOf(ids, nameOf);
  const order = ids.flatMap((id) => shots.find((shot) => shot.id === id) ?? []);
  const pictures: { shot: Shot; assetId: string }[] = [];
  for (const [index, shot] of order.entries()) {
    try {
      pictures.push({ shot, assetId: await pictureOf(shot) });
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      leftOut.push({ id: shot.id, name: shot.name, why });
    }
    onDone?.(index + 1, order.length);
  }
  const [first] = pictures;
  if (!first) {
    throw new Error(leftOut[0]?.why ?? 'None of the photos can be read.');
  }
  const frame = {
    width: Math.max(...pictures.map(({ shot }) => shot.size.width)),
    height: Math.max(...pictures.map(({ shot }) => shot.size.height)),
  };
  const name = translate('{name} in layers', {
    name: stripExtension(first.shot.name),
  });
  const photo = await openClearPhoto(frame, name);
  const layerIds: string[] = [];
  usePhotoStore.getState().openWith(photo.id, (now) =>
    chained(
      now,
      pictures.toReversed().map(({ shot, assetId }) => (on) => {
        const made = placePicture(
          on,
          {
            assetId,
            picture: shot.size,
            frame,
            name: stripExtension(shot.name) || shot.name,
            whole: true,
          },
          [],
        );
        if (made) layerIds.unshift(made.result);
        return made;
      }),
    ),
  );
  return { id: photo.id, name: photo.name, layerIds, leftOut };
}

/** The same for a person: how far it is, the new photo shown, and what isn't in it. */
export async function openAsLayers(ids: readonly string[]) {
  const title = translate('Putting the photos on layers…');
  const busy = toast.add({ type: 'loading', title, timeout: 0 });
  try {
    const { id, leftOut } = await holdingLeave('export', () =>
      stackAsLayers(ids, (done, total) =>
        toast.update(busy, {
          title,
          description: translate('{done} of {total}', { done, total }),
        }),
      ),
    );
    showPhoto(id);
    if (leftOut.length) {
      toast.add({
        type: 'info',
        title: translate('Left out: {photos}', {
          photos: leftOutWords(leftOut),
        }),
        timeout: 0,
      });
    }
  } catch (error) {
    toast.add({
      type: 'error',
      title: translate('Couldn’t put the photos on layers'),
      description:
        error instanceof Error
          ? shortenMiddle(translate(error.message), 200)
          : undefined,
    });
  } finally {
    toast.close(busy);
  }
}
