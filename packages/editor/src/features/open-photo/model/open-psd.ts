import {
  addPixelChannels,
  hasBuiltPaths,
  importPsdLayers,
  type PsdFile,
  psdLayers,
  psdPixels,
  stepAssets,
  withPlainPaths,
} from '@photo/doc';
import {
  clippingPathOf,
  psdAlphaCount,
  psdFacts,
  readPsdPlanes,
  readPsdProfile,
  type Size,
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
import { loadPaper } from '../../../shared/lib/paper';
import {
  channelFile,
  channelKey,
  filePicture,
  pictureFile,
  readPsdFile,
} from '../lib/psd-pictures';
import { openClearPhoto } from './clear-photo';
import { openClipping } from './open-clipping';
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

/** The file with its shapes worked out; as it is where paper.js doesn't load. */
const plainPaths = async (psd: PsdFile): Promise<PsdFile> =>
  hasBuiltPaths(psd)
    ? loadPaper().then(
        (paper) => withPlainPaths(psd, paper),
        () => psd,
      )
    : psd;

const NOT_PSD = 'It is not a Photoshop file.';
const DAMAGED =
  'It is damaged or cut short: neither its layers nor its picture can be read.';

/** What `opened` opens, or that the file is damaged. */
const damagedUnless = (opened: Promise<PsdOpened>) =>
  opened.catch(() => {
    throw new Error(DAMAGED);
  });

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
  const bytes = new Uint8Array(file.bytes);
  const facts = psdFacts(bytes);
  if (!facts) throw new Error(NOT_PSD);
  const name = baseName(file.name);
  const deep = facts.depth > 8 ? facts.depth : undefined;
  // The library leaves out the extra channels: they are read here.
  const planes = psdAlphaCount(bytes) ? readPsdPlanes(bytes) : null;
  const channels: { name: string; asset: string }[] = [];
  for (const [index, alpha] of (planes?.alphas ?? []).entries()) {
    const asset = addAsset(await channelFile(alpha.data, planes as Size));
    channels.push({ name: alpha.name, asset });
    if (file.from) {
      setAssetOrigin(asset, {
        file: file.from,
        part: { kind: 'psd', key: channelKey(index) },
      });
    }
  }
  const clipping = await clippingPathOf(new Blob([file.bytes]));
  /** The file's own picture, as a photo without layers. */
  const openPicture = async (skipped: string[]): Promise<PsdOpened> => {
    const { photo } = await createPhoto(
      await filePicture(file.bytes),
      `${name}.png`,
      undefined,
      { bits: deep },
    );
    const saved = addPixelChannels(photo, channels);
    usePhotoStore
      .getState()
      .addPhotos([saved ? { ...photo, channels: saved.channels } : photo]);
    openClipping(photo.id, clipping);
    return { photoId: photo.id, layerIds: [], skipped };
  };
  if (!facts.layered) return damagedUnless(openPicture([]));
  const library = await loadAgPsd();
  const psd = await readPsdFile(library, file.bytes, {
    skipLinkedFilesData: false,
  }).then(plainPaths, () => null);
  // Damaged in its layers only: the picture they made is still there.
  if (!psd?.children?.length) {
    if (!facts.pictured) throw new Error(DAMAGED);
    return damagedUnless(
      openPicture(['the layers, which are damaged (as the picture they made)']),
    );
  }
  // The colors of its deep layers are in the file's profile.
  const profile = deep ? readPsdProfile(bytes) : undefined;
  const photo = await openClearPhoto(psd, name, deep);
  const assets: Record<string, string> = {};
  for (const picture of psdPixels(psd)) {
    const blob = await pictureFile(psd, picture, profile);
    if (!blob) continue;
    const id = addAsset(blob);
    assets[picture.key] = id;
    if (file.from) {
      setAssetOrigin(id, {
        file: file.from,
        part: { kind: 'psd', key: picture.key },
      });
    }
  }
  const layers = psdLayers(psd, { name, assets });
  const made = usePhotoStore.getState().openWith(photo.id, (now) => {
    const imported = importPsdLayers(now, layers, name);
    const saved = addPixelChannels(now, channels);
    return imported && saved
      ? { ...imported, channels: saved.channels }
      : imported;
  });
  openClipping(photo.id, clipping);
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
      const bytes = await file.arrayBuffer();
      // A flattened file's picture is read without the library.
      const loaded =
        !psdFacts(new Uint8Array(bytes))?.layered ||
        (await loadAgPsd().then(
          () => true,
          () => false,
        ));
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
        bytes,
        from: file,
      });
      ids.push(opened.photoId);
      announceSkipped(file.name, opened.skipped);
    } catch (error) {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", {
          name: shortenMiddle(file.name),
        }),
        description: translate(
          error instanceof Error && error.message === NOT_PSD
            ? NOT_PSD
            : DAMAGED,
        ),
      });
    } finally {
      clearTimeout(slow);
      if (busy) toast.close(busy);
    }
  }
  return ids;
}
