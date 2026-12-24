import {
  addPixelChannels,
  importPsdLayers,
  psdLayers,
  psdPixels,
  stepAssets,
  withLightPixels,
} from '@photo/doc';
import {
  psdAlphaCount,
  psdDepth,
  readPsdPlanes,
  readPsdProfile,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  addAsset,
  createPhoto,
  forgetAssets,
  setAssetOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { loadAgPsd } from '../../../shared/lib/ag-psd';
import { shortenMiddle } from '../../../shared/lib/format';
import { decodedToPng } from '../lib/decoded-file';
import {
  channelFile,
  channelKey,
  compositeFile,
  holdsLight,
  pictureFile,
  planesFile,
  readPsdFile,
} from '../lib/psd-pictures';
import { openClearPhoto } from './clear-photo';
import { announceSkipped } from './open-svg';

/*
 * Photoshop files (.psd, and .psb, the large document format) come in as
 * layers (F4a): a see-through canvas the file's size with each of its
 * layers as a layer, as an SVG file does. The library that reads them
 * (ag-psd) loads from the CDN the first time; doc maps what it read
 * (`psdLayers`). A flattened file, with no layers, opens as its picture.
 * Its alpha channels, which the library leaves out, come in as saved
 * selections (`readPsdPlanes`). A 16- or 32-bit file keeps its depth
 * (docs/high-bit-pipeline.md, P2): its layers' pixels as float TIFFs at
 * their precision, its own picture read by the engine, and the photo the
 * bits it had.
 */

/** A Photoshop file, by its type or its name. */
export const isPsdFile = (file: File) =>
  file.type === 'image/vnd.adobe.photoshop' || /\.ps[db]$/i.test(file.name);

const baseName = (name: string) =>
  name.replace(/\.ps[db]$/i, '').trim() || 'Photoshop file';

export type PsdOpened = {
  photoId: string;
  /** The layers made, one per layer at the top of the file. */
  layerIds: string[];
  /** What did not come in, in plain words. */
  skipped: string[];
};

/**
 * A Photoshop file opened as a new photo with its layers. Throws when the
 * library can't load or the file is not one it reads. `from`: the person's
 * file it is, where its work finds the layers' pixels again.
 */
export async function openPsd(file: {
  name: string;
  bytes: ArrayBuffer;
  from?: File;
}): Promise<PsdOpened> {
  const library = await loadAgPsd();
  const psd = readPsdFile(library, file.bytes, { skipLinkedFilesData: false });
  const name = baseName(file.name);
  const depth = psdDepth(new Uint8Array(file.bytes)) ?? 8;
  const deep = depth > 8 ? depth : undefined;
  // The colors of its deep layers are in the file's profile.
  const profile = deep ? readPsdProfile(new Uint8Array(file.bytes)) : undefined;
  // The library reads extra channels into the picture's pixels: with
  // alpha channels, the picture and the channels are read here.
  const planes = psdAlphaCount(new Uint8Array(file.bytes))
    ? readPsdPlanes(new Uint8Array(file.bytes))
    : null;
  const channels: { name: string; asset: string }[] = [];
  for (const [index, alpha] of (planes?.alphas ?? []).entries()) {
    const asset = addAsset(await channelFile(alpha.data, psd));
    channels.push({ name: alpha.name, asset });
    if (file.from) {
      setAssetOrigin(asset, {
        file: file.from,
        part: { kind: 'psd', key: channelKey(index) },
      });
    }
  }
  if (!psd.children?.length) {
    // A deep one's picture the engine reads, at its depth.
    const picture = deep
      ? decodedToPng(new Blob([file.bytes])).then(({ blob }) => blob)
      : ((planes && planesFile(planes)) ?? compositeFile(psd));
    if (!picture) throw new Error('There is no picture in this file.');
    const { photo } = await createPhoto(
      await picture,
      `${name}.png`,
      undefined,
      // 32 bits hold light past white.
      { bits: deep, hdr: depth === 32 },
    );
    const saved = addPixelChannels(photo, channels);
    usePhotoStore
      .getState()
      .addPhotos([saved ? { ...photo, channels: saved.channels } : photo]);
    return { photoId: photo.id, layerIds: [], skipped: [] };
  }
  const photo = await openClearPhoto(psd, name, deep);
  const assets: Record<string, string> = {};
  const light = new Set<string>();
  for (const picture of psdPixels(psd)) {
    const blob = await pictureFile(psd, picture, library, profile);
    if (!blob) continue;
    const id = addAsset(blob);
    assets[picture.key] = id;
    if (holdsLight(picture)) light.add(id);
    if (file.from) {
      setAssetOrigin(id, {
        file: file.from,
        part: { kind: 'psd', key: picture.key },
      });
    }
  }
  const layers = psdLayers(psd, { name, assets });
  const made = usePhotoStore.getState().edit(photo.id, (now) => {
    const imported = importPsdLayers(now, layers, name);
    if (!imported) return imported;
    const saved = addPixelChannels(now, channels);
    return {
      ...imported,
      steps: withLightPixels(imported.steps, light),
      ...(saved ? { channels: saved.channels } : {}),
    };
  });
  // Pixels nothing came to draw (a group's mask inside a group …) go.
  const used = new Set(made ? stepAssets(layers.steps) : []);
  forgetAssets(Object.values(assets).filter((id) => !used.has(id)));
  return {
    photoId: photo.id,
    layerIds: made?.layerIds ?? [],
    skipped: layers.skipped,
  };
}

/** How long opening may take before it says so. */
const SLOW_OPEN_MS = 400;

/** Opens Photoshop files as new photos with their layers. Returns their photo ids. */
export async function openPsdFiles(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    let busy: ReturnType<typeof toast.add> | null = null;
    // The first file loads the library, and large ones take a moment.
    const slow = setTimeout(() => {
      busy = toast.add({
        type: 'loading',
        title: translate('Opening the photo…'),
        timeout: 0,
      });
    }, SLOW_OPEN_MS);
    try {
      const loaded = await loadAgPsd().then(
        () => true,
        () => false,
      );
      if (!loaded) {
        toast.add({
          type: 'error',
          title: translate("Couldn't open {name}", {
            name: shortenMiddle(file.name),
          }),
          description: translate(
            'Opening Photoshop files needs a connection the first time. Check your connection and try again.',
          ),
        });
        continue;
      }
      const opened = await openPsd({
        name: file.name,
        bytes: await file.arrayBuffer(),
        from: file,
      });
      ids.push(opened.photoId);
      announceSkipped(file.name, opened.skipped);
    } catch {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", {
          name: shortenMiddle(file.name),
        }),
        description: translate('It is not a Photoshop file, or it is damaged.'),
      });
    } finally {
      clearTimeout(slow);
      if (busy) toast.close(busy);
    }
  }
  return ids;
}
