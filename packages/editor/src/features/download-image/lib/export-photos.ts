import {
  ARTBOARDS_TOOL,
  animationOf,
  artboardsOf,
  cutToBytes,
  type ExportSettings,
  exportExtension,
  exportedBoards,
  exportedInfo,
  exportFileName,
  exportSizing,
  exportSteps,
  FILE_NAME_BYTES,
  fitFileName,
  type NameFacts,
  screenRuns,
  timelineOf,
} from '@photo/doc';
import { MAX_CANVAS, type Size, withDensity } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  computedPhoto,
  failureSaid,
  notDrawn,
  notDrawnSaid,
  outputOf,
  renderStepsFiles,
  usePhotoStore,
} from '../../../entities/photo';
import { loadKeywordList, readWorkRecordOf } from '../../../entities/work';
import { deviceTitle } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import type { Smaller } from '../../../shared/lib/smaller';
import { createZip, type ZipEntry } from '../../../shared/lib/zip';
import { saver } from '../../../shared/platform';
import { bringKeptLogo, rememberExportSettings } from '../model/export-presets';
import { exportedFile } from './output';
import { outputSettingsOf } from './save-for';
import { avifInfoBytes, withInfo } from './xmp';

/*
 * Lightroom's Export: several photos at once, each made from its finished
 * picture with the same settings (doc's `exportSteps`: size, output
 * sharpening, a watermark, the file at its bit depth and in its color
 * space, the profile embedded as it is written), named from a template, what the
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
  /**
   * Set when the file isn't quite as asked, saying how, in English: smaller
   * than asked (larger than a canvas makes yet), or what the size limit
   * did (shrank it, lowered its quality, or couldn't be met).
   */
  note?: string;
};

/** Today, as the person's calendar has it: YYYY-MM-DD. */
function today() {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** "name.jpg", then "name-2.jpg" when two files would share a name. */
function unique(used: Set<string>, base: string, extension: string, keep = '') {
  // Cut to fit by bytes, what tells the files apart kept (RT-163).
  let name = fitFileName(base, `${keep}.${extension}`);
  for (let n = 2; used.has(name.toLowerCase()); n++) {
    name = fitFileName(base, `${keep}-${n}.${extension}`);
  }
  used.add(name.toLowerCase());
  return name;
}

let runs = 0;

/** A picture watermark as an export draws it. */
type Mark = {
  /** Its width over its height. */
  aspect: number;
  /** Set when its photo has a layer that couldn't be drawn: it is on every file without it. */
  smaller?: Smaller;
};

/**
 * A picture watermark's shape and what it lacks, from the open photo. A
 * logo kept with the settings is handed to the render first; open or not,
 * the photo it came from doesn't matter.
 */
async function pictureMark(settings: ExportSettings): Promise<Mark> {
  const kept = settings.watermark?.logo;
  if (kept) {
    await bringKeptLogo(kept);
    return { aspect: kept.width / kept.height };
  }
  const id = settings.watermark?.picture;
  if (!id) return { aspect: 1 };
  if (!usePhotoStore.getState().photos[id]) {
    throw new Error('The watermark’s picture is not open.');
  }
  const { photo, results } = await computedPhoto(id);
  const logo = outputOf(photo, results);
  const smaller = notDrawnSaid(notDrawn(id), { photos: true });
  return {
    aspect: logo.width / Math.max(1, logo.height),
    ...(smaller ? { smaller } : {}),
  };
}

/** A file of an export, before it is put in a ZIP: what made it, and what its photo's words can say. */
export type ExportEntry = ZipEntry & {
  photoId: string;
  width: number;
  height: number;
  facts: NameFacts;
  /** The size the settings asked for, when a canvas made it smaller. */
  asked?: Size;
  /** What the file layer said of it: a size limit that shrank it. */
  note?: string;
  /** The rest that isn't as asked, each on its own: a layer that couldn't be drawn, a video made smaller. */
  smaller?: Smaller[];
};

/** One photo's files, made with the settings; `index` is its place in the export. */
async function filesOf(
  photoId: string,
  settings: ExportSettings,
  index: number,
  mark: Mark,
  used: Set<string>,
  several: boolean,
): Promise<ExportEntry[]> {
  const { photo, results: result } = await computedPhoto(photoId);
  const record = await readWorkRecordOf(photoId).catch(() => null);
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
    const file = await exportedFile(photoId, 'original', null, undefined, {
      several,
    });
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
        ...(file.smaller ? { smaller: [file.smaller] } : {}),
      },
    ];
  }
  const missing = [
    notDrawnSaid(notDrawn(photoId), { photos: several }) ?? [],
    mark.smaller ?? [],
  ].flat();
  const own = outputSettingsOf(photo);
  const files: ExportEntry[] = [];
  const info = exportedInfo(photo.info, settings.metadata);
  const keywordList = await loadKeywordList();
  for (const { settings: each, suffix } of screenRuns(settings)) {
    // Past a canvas's largest, as large as one makes, and said.
    const { size, asked } = exportSizing(each, output);
    runs += 1;
    const steps = exportSteps(each, output, {
      own,
      pictureAspect: mark.aspect,
    });
    const { values } = steps[steps.length - 1];
    if (values.format === 'image/avif' && values.mode === 'size') {
      // Its limit counts what is said in it.
      const room = avifInfoBytes(info, keywordList) / 1000;
      values.targetKB = Number(values.targetKB) - room;
    }
    // Each artboard on its own, its box scaled as the picture came out.
    if (screens && boards) {
      steps.push({
        toolId: ARTBOARDS_TOOL,
        values: { boards: exportedBoards(boards, output, size) },
      });
    }
    // On the photo's finished picture as the engine has it: nothing its
    // file cut (a wide color space's colors, past white) is lost.
    const made = await renderStepsFiles(`export:${runs}`, output.blob, steps, {
      from: photoId,
    });
    for (const [k, file] of made.entries()) {
      // At its own depth, its pixels untouched.
      const blob = await withDensity(
        await withInfo(file.blob, info, keywordList),
        each.ppi,
      );
      const width = file.width || size.width;
      const height = file.height || size.height;
      const base = exportFileName(each.naming, facts(width, height), index);
      // An artboard's name takes at most half the file's name (RT-163).
      const board =
        made.length > 1
          ? `-${cutToBytes(String(file.name ?? k + 1), FILE_NAME_BYTES / 2)}`
          : '';
      files.push({
        name: unique(
          used,
          base,
          exportExtension(extensionFor(blob.type), each.naming),
          `${board}${suffix}`,
        ),
        blob,
        photoId,
        width,
        height,
        facts: facts(width, height),
        ...(asked ? { asked } : {}),
        ...(file.note ? { note: file.note } : {}),
        ...(missing.length ? { smaller: missing } : {}),
      });
    }
  }
  return files;
}

/** How a file of an export isn't quite as asked, in English for the agent; undefined when it is. */
function noteOf(entry: ExportEntry): string | undefined {
  const said = [
    entry.asked
      ? `Asked ${entry.asked.width} × ${entry.asked.height} px: made ${entry.width} × ${entry.height} px, as large as a canvas makes yet (${MAX_CANVAS} px a side).`
      : '',
    entry.note ?? '',
    ...(entry.smaller ?? []).map((each) => each.note),
  ].filter(Boolean);
  return said.length ? said.join(' ') : undefined;
}

/**
 * What the person is told of an export's files that aren't quite as asked
 * (larger than a canvas makes, or what the size limit did); undefined
 * when every file is.
 */
export function exportedWords(
  entries: readonly Pick<ExportEntry, 'asked' | 'note' | 'smaller'>[],
): string | undefined {
  const large = entries.filter((entry) => entry.asked).length;
  // The file layer's own words (English, as the render worker writes them), once each.
  const notes = [
    ...new Set(
      entries.flatMap(({ smaller, note }) => [
        ...(smaller ?? []).map((each) => each.said),
        ...(note ? [note] : []),
      ]),
    ),
  ];
  const said = [
    large === 1
      ? translate(
          'A file is as large as {device} makes one for now, {most} px a side: smaller than asked.',
          { device: translate(deviceTitle()), most: MAX_CANVAS },
        )
      : large > 1
        ? translate(
            '{count} files are as large as {device} makes one for now, {most} px a side: smaller than asked.',
            {
              count: large,
              device: translate(deviceTitle()),
              most: MAX_CANVAS,
            },
          )
        : '',
    ...notes,
  ].filter(Boolean);
  return said.length ? said.join(' ') : undefined;
}

/**
 * The photos' files made with the settings, in the order given, named
 * apart. Throws when a photo isn't open.
 */
export async function exportEntries(
  photoIds: readonly string[],
  settings: ExportSettings,
): Promise<ExportEntry[]> {
  const mark = await pictureMark(settings);
  const used = new Set<string>();
  const entries: ExportEntry[] = [];
  for (const [index, photoId] of photoIds.entries()) {
    entries.push(
      ...(await filesOf(
        photoId,
        settings,
        index,
        mark,
        used,
        photoIds.length > 1,
      )),
    );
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
): Promise<{
  blob: Blob;
  name: string;
  files: ExportedPhotoFile[];
  /** What the person is told when files aren't quite as asked. */
  said?: string;
}> {
  if (!photoIds.length) throw new Error('No photos to export.');
  const entries = await exportEntries(photoIds, settings);
  const words = exportedWords(entries);
  const files = entries.map((entry): ExportedPhotoFile => {
    const note = noteOf(entry);
    return {
      photoId: entry.photoId,
      name: entry.name,
      width: entry.width,
      height: entry.height,
      bytes: entry.blob.size,
      ...(note ? { note } : {}),
    };
  });
  const said = words ? { said: words } : {};
  if (entries.length === 1) {
    return { blob: entries[0].blob, name: entries[0].name, files, ...said };
  }
  const blob = await createZip(
    entries.map(({ name, blob }) => ({ name, blob })),
  );
  return { blob, name: 'photos.zip', files, ...said };
}

/**
 * Exports the photos with the settings and saves the file, saying how it
 * went once it is saved; the export, or null when it failed. `saved` is
 * false when the person cancelled the save dialog: the files were made and
 * are given, nothing is said.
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
    const exported = await holdingLeave('export', async () => {
      const made = await exportPhotos(photoIds, settings);
      return { ...made, saved: await saver().save(made.blob, made.name) };
    });
    if (!exported.saved) {
      toast.close(progress);
      return exported;
    }
    const { files } = exported;
    void rememberExportSettings(settings);
    toast.update(progress, {
      type: exported.said ? 'info' : 'success',
      title:
        files.length === 1
          ? translate('1 file exported')
          : translate('{count} files exported', { count: files.length }),
      // A file not quite as asked is never a surprise.
      ...(exported.said ? { description: exported.said } : {}),
      timeout: exported.said ? 8000 : 4000,
    });
    return exported;
  } catch (error) {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t export the photos'),
      description: failureSaid(
        error,
        translate('Check that they are open, then try again.'),
      ),
      timeout: 6000,
    });
    return null;
  }
}
