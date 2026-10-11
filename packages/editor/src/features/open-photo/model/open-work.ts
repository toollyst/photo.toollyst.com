import { readDocument } from '@photo/engine-director';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import {
  addAsset,
  assetBlob,
  createPhoto,
  isProjectFile,
  type PhotoOrigin,
  setPhotoOrigin,
  unpackProject,
  usePhotoStore,
} from '../../../entities/photo';
import { findSample } from '../../../entities/sample';
import {
  readWorkAsset,
  readWorkDocument,
  readWorkRecordOf,
  readWorkThumb,
  type WorkRecord,
} from '../../../entities/work';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { isHeic } from '../../../shared/lib/image';
import { photoSources } from '../../../shared/platform';

import { heicToJpeg } from '../lib/heic';
import { blankCanvas } from './new-canvas';
import { pickPhotoFiles } from './open-photos';

/*
 * Opening a work again (Home's Recent, an agent's open_recent): its photo is
 * found where it is (docs/release-plan.md §5a), its layers go back on. When
 * the device can't find the photo (it moved, or was pasted, or the browser
 * keeps no file handles) the person picks it again.
 */

/**
 * Why a work's photo has to be picked again: it isn't where it was, the
 * device kept no way to find it, or the browser wants the person to allow
 * reading it again (a click does: opening a work's address asks no one).
 */
export type PickReason = 'missing' | 'not-kept' | 'permission';

/** The work whose photo the person is asked to pick again, if any. */
export const usePickAgainStore = create<{
  work: { id: string; name: string; reason: PickReason } | null;
}>()(() => ({ work: null }));

/** What opening a work came to. */
export type WorkOpening =
  | { opened: string }
  | { pick: PickReason }
  | { problem: string };

/** The file typed as it was when opened, when the device didn't say. */
const typed = (file: File, record: WorkRecord) =>
  !file.type && record.source.kind === 'file' && record.source.type
    ? new File([file], file.name, {
        type: record.source.type,
        lastModified: file.lastModified,
      })
    : file;

/** The picture to open: a project file's photo, a HEIC photo as JPEG. */
async function pictureOf(file: File): Promise<Blob> {
  if (isProjectFile(file)) return (await unpackProject(file)).source.blob;
  if (isHeic(file)) return (await heicToJpeg(file)).blob;
  return file;
}

/** Says when the photo isn't quite the one the work was made on. */
function tellDifferences(
  record: WorkRecord,
  size: { width: number; height: number },
  file: File | null,
) {
  const name = shortenMiddle(record.name);
  const shape = (each: { width: number; height: number }) =>
    each.width / each.height;
  if (Math.abs(shape(size) / shape(record) - 1) > 0.01) {
    toast.add({
      type: 'warning',
      title: translate('This photo has a different shape'),
      description: translate(
        '{name} was edited on a photo of another shape, so its layers may sit differently.',
        { name },
      ),
      timeout: 8000,
    });
    return;
  }
  if (size.width !== record.width || size.height !== record.height) {
    toast.add({
      type: 'info',
      title: translate('This photo is a different size'),
      description: translate(
        '{name} was edited on a photo of another size. Its layers keep their places on it.',
        { name },
      ),
    });
    return;
  }
  const source = record.source;
  if (
    file &&
    source.kind === 'file' &&
    source.size !== null &&
    (file.size !== source.size ||
      (source.modified !== null && file.lastModified !== source.modified))
  ) {
    toast.add({
      type: 'info',
      title: translate('The photo changed'),
      description: translate(
        '{name} was saved again since you edited it. Your layers are on it as it is now.',
        { name },
      ),
    });
  }
}

/** Opens the work on `picture`, with its layers and their pixels. */
async function openOn(
  record: WorkRecord,
  picture: Blob,
  origin: PhotoOrigin,
): Promise<string> {
  const document = readDocument(await readWorkDocument(record.id));
  // The pixels first: the layers draw them as soon as the photo runs.
  for (const id of record.assets) {
    if (assetBlob(id)) continue;
    const blob = await readWorkAsset(record.id, id);
    if (blob) addAsset(blob, id);
  }
  // Its thumbnail shows until its layers are calculated, never step by step.
  const thumb = record.thumb ? await readWorkThumb(record.id) : null;
  const { photo } = await createPhoto(picture, record.name, record.id);
  setPhotoOrigin(photo.id, origin);
  const store = usePhotoStore.getState();
  store.addPhotos(
    [
      {
        ...photo,
        ...document,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        firstLook:
          thumb && record.thumb
            ? {
                url: URL.createObjectURL(thumb),
                width: record.thumb.width,
                height: record.thumb.height,
                owned: true,
              }
            : undefined,
      },
    ],
    // Not as a new photo: a tool waiting for one (a tool page) stays off it.
    { open: false },
  );
  usePhotoStore.getState().openPhoto(photo.id);
  return photo.id;
}

const failed = (record: { name: string } | null, error: unknown) => {
  const problem =
    error instanceof Error && /newer version/.test(error.message)
      ? translate(
          'It was saved by a newer version of the app. Update the app to open it.',
        )
      : translate('Its settings are damaged.');
  toast.add({
    type: 'error',
    title: translate("Couldn't open {name}", {
      name: shortenMiddle(record?.name ?? ''),
    }),
    description: problem,
  });
  return { problem };
};

/**
 * Opens a work: shows it when it is open already, else finds its photo and
 * puts its layers back on. Call it on a click: a browser may ask to read
 * the photo again. When the photo can't be found, asks the person to pick
 * it (the Pick again dialog) unless `ask` is false.
 */
export async function openWork(
  id: string,
  { ask = true }: { ask?: boolean } = {},
): Promise<WorkOpening> {
  if (usePhotoStore.getState().photos[id]) {
    usePhotoStore.getState().openPhoto(id);
    return { opened: id };
  }
  const record = await readWorkRecordOf(id);
  if (!record) {
    return failed(null, new Error('gone'));
  }
  const { source } = record;
  try {
    if (source.kind === 'canvas') {
      const picture = await blankCanvas(
        record.width,
        record.height,
        source.background ?? 'transparent',
      );
      return { opened: await openOn(record, picture, source) };
    }
    if (source.kind === 'sample') {
      // The sample is the photo: opened from it again, never a copy.
      const sample = await findSample(source.id);
      if (!sample) {
        if (ask) {
          usePickAgainStore.setState({
            work: { id, name: record.name, reason: 'missing' },
          });
        }
        return { pick: 'missing' };
      }
      const file = new File([await sample.file()], `${sample.id}.toollyst`);
      return {
        opened: await openOn(record, await pictureOf(file), {
          kind: 'sample',
          id: sample.id,
          asOpened: null,
        }),
      };
    }
    let found = source.ref ? await photoSources().open(source.ref) : 'missing';
    if (found === 'needs-permission' && source.ref) {
      // Without a click (a work's address opening) the browser won't ask.
      const allowed = await photoSources()
        .request(source.ref)
        .catch(() => false);
      found = allowed
        ? await photoSources().open(source.ref)
        : 'needs-permission';
    }
    if (found instanceof File) {
      const file = typed(found, record);
      const opened = await openOn(record, await pictureOf(file), {
        kind: 'file',
        file,
        ref: source.ref,
      });
      const photo = usePhotoStore.getState().photos[opened];
      if (photo) tellDifferences(record, photo.source, file);
      return { opened };
    }
    const reason: PickReason =
      found === 'needs-permission'
        ? 'permission'
        : source.ref
          ? 'missing'
          : 'not-kept';
    if (ask) {
      usePickAgainStore.setState({
        work: { id, name: source.name, reason },
      });
    }
    return { pick: reason };
  } catch (error) {
    return failed(record, error);
  }
}

/**
 * Opens a work on a photo the person picked again: its layers go on it, and
 * they are told when it isn't the same shape or size.
 */
export async function openWorkOn(id: string, file: File): Promise<WorkOpening> {
  const record = await readWorkRecordOf(id);
  if (!record) return failed(null, new Error('gone'));
  try {
    const opened = await openOn(record, await pictureOf(file), {
      kind: 'file',
      file,
    });
    const photo = usePhotoStore.getState().photos[opened];
    if (photo) tellDifferences(record, photo.source, null);
    return { opened };
  } catch (error) {
    return failed(record, error);
  }
}

/** The picker for the work being asked about; opens it on what is picked. */
export async function pickWorkPhoto(id: string): Promise<WorkOpening | null> {
  const [file] = await pickPhotoFiles({ multiple: false });
  if (!file) return null;
  usePickAgainStore.setState({ work: null });
  return openWorkOn(id, file);
}
