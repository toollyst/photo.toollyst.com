import { documentAssets, readAnew } from '@photo/doc';
import { pictureSize, type Size } from '@photo/engine';
import type { PhotoStamp } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';

import {
  addAsset,
  assetBlob,
  assetOrigin,
  forgetAssets,
  layerFrame,
  photoOrigin,
  refOf,
  setAssetOrigin,
  stampOf,
  usePhotoStore,
} from '../../../entities/photo';
import { type AssetLink, worksKept } from '../../../entities/work';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { photoSources } from '../../../shared/platform';
import { readLinkedParts } from '../lib/linked-parts';
import { openWork } from './open-work';

/*
 * Files of the person's changed in another app while a photo that reads
 * them is open (Photoshop's linked smart objects): noticed once the window
 * is come back to, said by name, and read again when asked to.
 */

/** A file changed since it was read: what of the photo is from it. */
export type ChangedFile = {
  ref: string;
  name: string;
  /** What it is now. */
  now: PhotoStamp;
  /** The layers' pictures read from it. */
  assets: { id: string; link: AssetLink }[];
  /** The photo itself is that file. */
  isPhoto: boolean;
};

const isSame = (
  now: PhotoStamp,
  was: { size: number; modified: number | null },
) => now.size === was.size && (!was.modified || now.modified === was.modified);

/** The files an open photo reads that aren't as they were when it read them. */
export async function changedFiles(photoId: string): Promise<ChangedFile[]> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return [];
  const files = new Map<string, ChangedFile>();
  const stamps = new Map<string, Promise<PhotoStamp | null>>();
  const look = async (
    origin: Parameters<typeof refOf>[0],
    note: (file: ChangedFile) => void,
  ) => {
    const ref = await refOf(origin);
    if (!ref) return;
    const asked =
      stamps.get(ref) ??
      photoSources()
        .stamp(ref)
        .catch(() => null);
    stamps.set(ref, asked);
    const now = await asked;
    if (!now || isSame(now, stampOf(origin))) return;
    const file = files.get(ref) ?? {
      ref,
      name: origin.file.name,
      now,
      assets: [],
      isPhoto: false,
    };
    files.set(ref, file);
    note(file);
  };
  const own = photoOrigin(photoId);
  // One inside a project is the project's to keep.
  if (own?.kind === 'file' && !own.inProject) {
    await look(own, (file) => {
      file.isPhoto = true;
    });
  }
  for (const id of documentAssets(photo)) {
    const origin = assetOrigin(id);
    if (!origin || origin.part.kind === 'project') continue;
    await look(origin, (file) => {
      const { size, modified } = stampOf(origin);
      file.assets.push({
        id,
        link: {
          ref: file.ref,
          name: origin.file.name,
          type: origin.file.type,
          size,
          modified,
          part: origin.part,
        },
      });
    });
  }
  return [...files.values()];
}

/** How large a picture is, from its first bytes; null when it can't be told. */
async function sizeOf(blob: Blob | null): Promise<Size | null> {
  if (!blob) return null;
  try {
    const head = await blob.slice(0, 256 * 1024).arrayBuffer();
    const size = pictureSize(new Uint8Array(head));
    if (size) return size;
    const bitmap = await createImageBitmap(blob);
    const drawn = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return drawn;
  } catch {
    return null;
  }
}

/** The layers' pictures read from their changed files again, as one edit. How many layers now show another picture. */
export async function readFilesAnew(
  photoId: string,
  files: readonly ChangedFile[],
): Promise<number> {
  const made: { from: string; to: string; was?: Size; now: Size }[] = [];
  for (const { ref, assets } of files) {
    if (!assets.length) continue;
    const file = await photoSources().open(ref);
    if (!(file instanceof File)) continue;
    const read = await readLinkedParts(
      file,
      assets.map(({ id, link }) => [id, link] as const),
    );
    for (const { id, link } of assets) {
      const blob = read.get(id);
      const now = await sizeOf(blob ?? null);
      if (!blob || !now) continue;
      const was = await sizeOf(assetBlob(id));
      const to = addAsset(blob);
      setAssetOrigin(to, { file, part: link.part, ref });
      made.push({ from: id, to, now, ...(was ? { was } : {}) });
    }
  }
  const changed = made.length
    ? usePhotoStore
        .getState()
        .edit(photoId, (photo) => readAnew(photo, made, layerFrame(photo)))
    : null;
  if (!changed) {
    forgetAssets(made.map(({ to }) => to));
    return 0;
  }
  return changed.length;
}

/** What has been said of a photo, by its files and when each was changed, and the words still there. */
const told = new Map<string, { what: string; notice: string }>();

function unsay(photoId: string) {
  const said = told.get(photoId);
  if (said) toast.close(said.notice);
  told.delete(photoId);
}

/** Reads all that changed again; the photo itself is opened anew, its layers on it. */
async function readAgain(photoId: string) {
  // What they are by now: the toast may have waited.
  const files = await changedFiles(photoId);
  const layers = await readFilesAnew(photoId, files);
  const isPhoto = files.some((file) => file.isPhoto);
  if (isPhoto && worksKept()) {
    usePhotoStore.getState().removePhoto(photoId);
    await openWork(photoId);
    return;
  }
  toast.add({
    type: layers ? 'success' : 'info',
    title: layers
      ? translate('The layers show the file as it is now')
      : translate('The changed file couldn’t be read.'),
    timeout: 2500,
  });
}

/** Photos on their small copy whose own file is said to be back. */
const back = new Map<string, string>();

/** A photo worked on from its small copy: once its own file is here again, it is opened on it. */
async function noticeBack(photoId: string) {
  const origin = photoOrigin(photoId);
  if (origin?.kind !== 'file' || !origin.small || !origin.ref) return;
  const isHere = await photoSources()
    .has(origin.ref)
    .catch(() => false);
  if (!isHere || back.has(photoId)) return;
  const notice = toast.add({
    type: 'info',
    title: translate('{name} is here again', {
      name: shortenMiddle(origin.file.name, 32),
    }),
    description: translate('Your edits go on the photo itself.'),
    timeout: 0,
    onClose: () => back.delete(photoId),
    actionProps: {
      children: translate('Use the photo'),
      onClick: async () => {
        toast.close(notice);
        usePhotoStore.getState().removePhoto(photoId);
        await openWork(photoId);
      },
    },
  });
  back.set(photoId, notice);
}

/** How often a photo on its small copy is looked for. */
const BACK_MS = 5000;

/** Looks whether the files of the photo shown were changed elsewhere, and says so once. */
export async function noticeChangedFiles(photoId: string | null) {
  if (!photoId) return;
  const files = (await changedFiles(photoId)).filter(
    // Opened again is the only way to see another photo: its work has to be kept.
    ({ assets, isPhoto }) => assets.length || (isPhoto && worksKept()),
  );
  const what = files
    .map(({ ref, now }) => `${ref} ${now.size} ${now.modified}`)
    .join('\n');
  if (told.get(photoId)?.what === what) return;
  unsay(photoId);
  const [first] = files;
  if (!first) return;
  const notice = toast.add({
    type: 'info',
    title:
      files.length === 1
        ? translate('{name} was changed in another app', {
            name: shortenMiddle(first.name, 32),
          })
        : translate('{count} files were changed in other apps', {
            count: files.length,
          }),
    description: files.some(({ isPhoto }) => isPhoto)
      ? translate('Read it again to see it here: your layers stay on it.')
      : translate('Read it again to see it here: its place and mask stay.'),
    timeout: 0,
    actionProps: {
      children: translate('Read again'),
      onClick: () => {
        unsay(photoId);
        void readAgain(photoId);
      },
    },
  });
  told.set(photoId, { what, notice });
}

/** Looks each time the window is come back to, and as another photo is shown. Returns the stop. */
export function startNoticingFiles(): () => void {
  const look = () => {
    const { activeId } = usePhotoStore.getState();
    void noticeChangedFiles(activeId).catch((error: unknown) => {
      console.warn('Files changed elsewhere', error);
    });
  };
  const lookBack = () => {
    const { activeId } = usePhotoStore.getState();
    if (activeId) void noticeBack(activeId);
  };
  const timer = setInterval(lookBack, BACK_MS);
  const stop = usePhotoStore.subscribe((now, before) => {
    if (now.activeId !== before.activeId) look();
  });
  window.addEventListener('focus', look);
  return () => {
    stop();
    clearInterval(timer);
    window.removeEventListener('focus', look);
  };
}
