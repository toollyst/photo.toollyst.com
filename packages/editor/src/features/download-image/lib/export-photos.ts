import {
  ARTBOARDS_TOOL,
  animationOf,
  artboardsOf,
  type ExportSettings,
  exportColorSpace,
  exportExtension,
  exportedInfo,
  exportFileName,
  exportSize,
  exportSteps,
  type NameFacts,
  screenRuns,
  timelineOf,
} from '@photo/doc';
import {
  decodeTiff,
  encodeTiff,
  RGB_SPACES,
  type RgbSpaceId,
  withDensity,
  withIcc,
  writeIcc,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  outputOf,
  renderStepsFiles,
  usePhotoStore,
} from '../../../entities/photo';
import { loadKeywordList, readWorkRecordOf } from '../../../entities/work';
import { translate } from '../../../shared/i18n';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { createZip, type ZipEntry } from '../../../shared/lib/zip';
import { saver } from '../../../shared/platform';
import { rememberExportSettings } from '../model/export-presets';
import { exportedFile } from './output';
import { outputSettingsOf } from './save-for';
import { withInfo } from './xmp';

/*
 * Lightroom's Export: several photos at once, each made from its finished
 * picture with the same settings (doc's `exportSteps`: size, output
 * sharpening, a watermark, the file), named from a template, what the
 * person wrote carried as asked, and the resolution written in. A photo
 * whose output is a PDF, its artboards' files or an animation gives those
 * as they are, named the same way. With Export for Screens, each photo
 * (each of its artboards on its own) once for every scale.
 */

/** One file of an export. */
export type ExportedPhotoFile = {
  photoId: string;
  name: string;
  width: number;
  height: number;
  bytes: number;
};

/** Today, as the person's calendar has it: YYYY-MM-DD. */
function today() {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** "name.jpg", then "name-2.jpg" when two files would share a name. */
function unique(used: Set<string>, base: string, extension: string) {
  let name = `${base}.${extension}`;
  for (let n = 2; used.has(name.toLowerCase()); n++) {
    name = `${base}-${n}.${extension}`;
  }
  used.add(name.toLowerCase());
  return name;
}

async function withResolution(blob: Blob, ppi: number) {
  if (blob.type !== 'image/jpeg' && blob.type !== 'image/png') return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return new Blob([withDensity(bytes, blob.type, ppi)], { type: blob.type });
}

/** A file whose numbers are in `space`, saying so: its profile embedded (a TIFF written again with it, at `ppi`). */
async function withProfile(blob: Blob, space: RgbSpaceId | null, ppi: number) {
  if (!space) return blob;
  const profile = RGB_SPACES[space];
  const icc = writeIcc(profile);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const tagged =
    blob.type === 'image/tiff'
      ? encodeTiff(await decodeTiff(bytes), ppi, icc)
      : withIcc(bytes, blob.type, icc, profile.name);
  return new Blob([tagged as BlobPart], { type: blob.type });
}

let runs = 0;

/** A picture watermark's shape: the open photo's width over its height. */
async function pictureAspect(settings: ExportSettings) {
  const id = settings.watermark?.picture;
  if (!id) return 1;
  const store = usePhotoStore.getState();
  if (!store.photos[id]) {
    throw new Error('The watermark’s picture is not open.');
  }
  await store.computePhoto(id);
  const { photos, results } = usePhotoStore.getState();
  const logo = outputOf(photos[id], results[id]);
  return logo.width / Math.max(1, logo.height);
}

/** A file of an export, before it is put in a ZIP: what made it, and what its photo's words can say. */
export type ExportEntry = ZipEntry & {
  photoId: string;
  width: number;
  height: number;
  facts: NameFacts;
};

/** One photo's files, made with the settings; `index` is its place in the export. */
async function filesOf(
  photoId: string,
  settings: ExportSettings,
  index: number,
  aspect: number,
  used: Set<string>,
): Promise<ExportEntry[]> {
  await usePhotoStore.getState().computePhoto(photoId);
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const record = await readWorkRecordOf(photoId).catch(() => null);
  const result = results[photoId];
  const output = outputOf(photo, result);
  const facts = (width: number, height: number): NameFacts => ({
    name: stripExtension(photo.name),
    info: photo.info,
    file: record?.file ?? null,
    width,
    height,
    today: today(),
  });
  const boards = artboardsOf(photo)?.boards ?? null;
  const screens = !!settings.screens?.length;
  // Files the photo makes on its own: its PDF, its artboards, its frames,
  // its video.
  if (
    result?.document ||
    (result?.tiles?.length && !(screens && boards)) ||
    animationOf(photo) ||
    timelineOf(photo)
  ) {
    const file = await exportedFile(photoId);
    const dot = file.name.lastIndexOf('.');
    const base = exportFileName(
      settings.naming,
      facts(output.width, output.height),
      index,
    );
    return [
      {
        name: unique(
          used,
          base,
          exportExtension(file.name.slice(dot + 1), settings.naming),
        ),
        blob: file.blob,
        photoId,
        width: output.width,
        height: output.height,
        facts: facts(output.width, output.height),
      },
    ];
  }
  const own = outputSettingsOf(photo);
  const files: ExportEntry[] = [];
  for (const { settings: each, suffix, scale } of screenRuns(settings)) {
    const size = exportSize(each, output);
    runs += 1;
    const steps = exportSteps(each, output, { own, pictureAspect: aspect });
    // Each artboard on its own, its box scaled with the picture.
    if (screens && boards) {
      steps.push({
        toolId: ARTBOARDS_TOOL,
        values: {
          boards: boards.map((board) => ({
            ...board,
            x: Math.round(board.x * scale),
            y: Math.round(board.y * scale),
            width: Math.max(1, Math.round(board.width * scale)),
            height: Math.max(1, Math.round(board.height * scale)),
          })),
        },
      });
    }
    const made = await renderStepsFiles(`export:${runs}`, output.blob, steps);
    for (const [k, file] of made.entries()) {
      const blob = await withResolution(
        await withInfo(
          await withProfile(file.blob, exportColorSpace(each, own), each.ppi),
          exportedInfo(photo.info, each.metadata),
          await loadKeywordList(),
        ),
        each.ppi,
      );
      const width = file.width || size.width;
      const height = file.height || size.height;
      const base = exportFileName(each.naming, facts(width, height), index);
      const board = made.length > 1 ? `-${file.name ?? k + 1}` : '';
      files.push({
        name: unique(
          used,
          `${base}${board}${suffix}`,
          exportExtension(extensionFor(blob.type), each.naming),
        ),
        blob,
        photoId,
        width,
        height,
        facts: facts(width, height),
      });
    }
  }
  return files;
}

/**
 * The photos' files made with the settings, in the order given, named
 * apart. Throws when a photo isn't open.
 */
export async function exportEntries(
  photoIds: readonly string[],
  settings: ExportSettings,
): Promise<ExportEntry[]> {
  const aspect = await pictureAspect(settings);
  const used = new Set<string>();
  const entries: ExportEntry[] = [];
  for (const [index, photoId] of photoIds.entries()) {
    entries.push(...(await filesOf(photoId, settings, index, aspect, used)));
  }
  return entries;
}

/**
 * The photos exported with the settings, in the order given: one file on
 * its own, several in one ZIP. Throws when a photo isn't open.
 */
export async function exportPhotos(
  photoIds: readonly string[],
  settings: ExportSettings,
): Promise<{ blob: Blob; name: string; files: ExportedPhotoFile[] }> {
  if (!photoIds.length) throw new Error('No photos to export.');
  const entries = await exportEntries(photoIds, settings);
  const files = entries.map(({ photoId, name, width, height, blob }) => ({
    photoId,
    name,
    width,
    height,
    bytes: blob.size,
  }));
  if (entries.length === 1) {
    return { blob: entries[0].blob, name: entries[0].name, files };
  }
  const blob = await createZip(
    entries.map(({ name, blob }) => ({ name, blob })),
  );
  return { blob, name: 'photos.zip', files };
}

/**
 * Exports the photos with the settings and saves the file, saying how it
 * went; the export, or null when it failed.
 */
export async function downloadPhotos(
  photoIds: readonly string[],
  settings: ExportSettings,
) {
  const progress = toast.add({
    type: 'loading',
    title:
      photoIds.length === 1
        ? translate('Exporting the photo…')
        : translate('Exporting {count} photos…', { count: photoIds.length }),
    timeout: 0,
  });
  try {
    const exported = await holdingLeave('export', () =>
      exportPhotos(photoIds, settings),
    );
    const { blob, name, files } = exported;
    saver().save(blob, name);
    rememberExportSettings(settings);
    toast.update(progress, {
      type: 'success',
      title:
        files.length === 1
          ? translate('1 file exported')
          : translate('{count} files exported', { count: files.length }),
      timeout: 4000,
    });
    return exported;
  } catch {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t export the photos'),
      description: translate('Check that they are open, then try again.'),
      timeout: 6000,
    });
    return null;
  }
}
