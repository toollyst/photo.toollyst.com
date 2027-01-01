import {
  ARTBOARDS_TOOL,
  animationOf,
  artboardsOf,
  cutToBytes,
  type ExportSettings,
  exportExtension,
  exportedBoards,
  exportedInfo,
  exportedShot,
  exportFileName,
  exportSizing,
  exportSteps,
  FILE_NAME_BYTES,
  type FileMetadata,
  fitFileName,
  infoOfAll,
  type NameFacts,
  type PhotoDocument,
  screenRuns,
  timelineOf,
} from '@photo/doc';
import {
  MAX_CANVAS,
  photoPageScale,
  type Size,
  withDensity,
  writePdf,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  computedPhoto,
  type FinishedOf,
  factsOf,
  failureSaid,
  finishedOf,
  isStepOn,
  type LayerRun,
  notDrawn,
  notDrawnSaid,
  outputOf,
  type Photo,
  photoOrigin,
  usePhotoStore,
  withFinished,
} from '../../../entities/photo';
import { loadKeywordList, readWorkRecordOf } from '../../../entities/work';
import { deviceTitle } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { settled } from '../../../shared/lib/settling';
import type { Smaller } from '../../../shared/lib/smaller';
import { createZip, type ZipEntry } from '../../../shared/lib/zip';
import { saver } from '../../../shared/platform';
import { bringKeptLogo, rememberExportSettings } from '../model/export-presets';
import { withInfo } from './file-info';
import { exportedFile } from './output';
import { outputSettingsOf } from './save-for';
import { standInSaid } from './stand-in';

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
export function today() {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** "name.jpg", then "name-2.jpg" when two files would share a name. */
export function unique(
  used: Set<string>,
  base: string,
  extension: string,
  keep = '',
) {
  // Cut to fit by bytes, what tells the files apart kept (RT-163).
  let name = fitFileName(base, `${keep}.${extension}`);
  for (let n = 2; used.has(name.toLowerCase()); n++) {
    name = fitFileName(base, `${keep}-${n}.${extension}`);
  }
  used.add(name.toLowerCase());
  return name;
}

/**
 * A JPEG, PNG or TIFF saying it is `ppi` pixels an inch, at its own depth
 * (a TIFF's strips untouched). The file layer has already embedded the
 * profile of the space its numbers are in.
 */
async function withResolution(blob: Blob, ppi: number) {
  if (!['image/jpeg', 'image/png', 'image/tiff'].includes(blob.type)) {
    return blob;
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return new Blob([withDensity(bytes, blob.type, ppi)], { type: blob.type });
}

/** A picture watermark as an export draws it. */
export type Mark = {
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
export async function pictureMark(settings: ExportSettings): Promise<Mark> {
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

/** A photo to make files of: an open one, or a work drawn apart from them. */
export type ExportTarget = Pick<Photo, 'id' | 'name' | 'info'> & {
  document: PhotoDocument;
  /** What its file says of itself. */
  file: FileMetadata | null;
  finished: FinishedOf;
  /** Open: what makes files of its own (a video, an animation) can be asked of it. */
  isOpen: boolean;
};

/** An open photo to make files of. Throws when it isn't open. */
export async function openTarget(photoId: string): Promise<ExportTarget> {
  // What the hand did and it doesn't have yet is in the file too.
  await settled(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const record = await readWorkRecordOf(photoId).catch(() => null);
  return {
    id: photoId,
    name: photo.name,
    info: photo.info,
    document: photo,
    // Not saved yet, or never (Recent off): its file is asked.
    file: record?.file ?? (await factsOf(photoOrigin(photoId))) ?? null,
    finished: finishedOf(photoId),
    isOpen: true,
  };
}

/** The step of a kind a document has on, among those that make its files. */
const fileStep = (document: PhotoDocument, toolId: string) =>
  document.steps.findLast(
    (step) => step.toolId === toolId && isStepOn(document, step),
  );

/** What files of its own a photo makes, whatever the settings: a PDF, an animation, a video. */
const makesOwn = (document: PhotoDocument) =>
  !!animationOf(document) ||
  !!timelineOf(document) ||
  !!fileStep(document, 'layer:pdf');

/** The one file a photo makes on its own. */
async function ownFile(
  { id, isOpen }: ExportTarget,
  several: boolean,
): Promise<{ blob: Blob; extension: string; size: Size; smaller?: Smaller }> {
  if (!isOpen) {
    throw new Error('It makes a video, an animation or a PDF: open it first.');
  }
  const { photo, results } = await computedPhoto(id);
  const { width, height } = outputOf(photo, results);
  const file = await exportedFile(id, 'original', null, undefined, {
    several,
  });
  return {
    blob: file.blob,
    extension: file.name.slice(file.name.lastIndexOf('.') + 1),
    size: { width, height },
    ...(file.smaller ? { smaller: file.smaller } : {}),
  };
}

const SPLIT_TOOL = 'layer:split';

/** How the files of an export are named and told: its place among the photos, the watermark, the names taken so far. */
export type ExportHow = {
  index: number;
  mark: Mark;
  used: Set<string>;
  several: boolean;
};

/**
 * One photo's files made with each of the settings (`how`: of the same
 * place), its picture finished once for them all. Each artboard, or tile
 * of a split, is a file.
 */
export async function photoFiles(
  target: ExportTarget,
  runs: readonly { settings: ExportSettings; how: ExportHow }[],
): Promise<ExportEntry[][]> {
  const { id: photoId, document, info } = target;
  const facts = (width: number, height: number): NameFacts => ({
    name: stripExtension(target.name),
    info,
    file: target.file,
    width,
    height,
    today: today(),
  });
  if (makesOwn(document)) {
    const several = runs.some(({ how }) => how.several);
    const { blob, extension, size, smaller } = await ownFile(target, several);
    const { width, height } = size;
    return runs.map(({ settings: { naming }, how }) => [
      {
        name: unique(
          how.used,
          exportFileName(naming, facts(width, height), how.index),
          exportExtension(extension, naming),
        ),
        blob,
        photoId,
        width,
        height,
        facts: facts(width, height),
        ...(smaller ? { smaller: [smaller] } : {}),
      },
    ]);
  }
  const boards = artboardsOf(document)?.boards ?? null;
  const split = boards ? null : fileStep(document, SPLIT_TOOL);
  const own = outputSettingsOf(document);
  const words = await loadKeywordList();
  return withFinished(target.finished, async ({ size, missing, files }) => {
    const all: ExportEntry[][] = [];
    for (const { settings, how } of runs) {
      const { index, mark, used, several } = how;
      const lacks = [
        notDrawnSaid(missing, { photos: several }) ?? [],
        mark.smaller ?? [],
        standInSaid(photoId) ?? [],
      ].flat();
      const entries: ExportEntry[] = [];
      for (const { settings: each, suffix } of screenRuns(settings)) {
        // Past a canvas's largest, as large as one makes, and said.
        const { size: to, asked } = exportSizing(each, size);
        const steps: LayerRun[] = exportSteps(each, size, {
          own,
          pictureAspect: mark.aspect,
        });
        // Each artboard on its own, its box scaled as the picture came out.
        if (boards) {
          steps.push({
            toolId: ARTBOARDS_TOOL,
            values: { boards: exportedBoards(boards, size, to) },
          });
        } else if (each.split || split) {
          steps.push({
            toolId: SPLIT_TOOL,
            values: each.split ?? split?.values,
          });
        }
        const made = await files(steps);
        for (const [k, file] of made.entries()) {
          const blob = await withResolution(
            await withInfo(
              file.blob,
              exportedInfo(info, each.metadata),
              words,
              exportedShot(info, target.file, each),
            ),
            each.ppi,
          );
          const width = file.width || to.width;
          const height = file.height || to.height;
          const base = exportFileName(each.naming, facts(width, height), index);
          // An artboard's name takes at most half the file's name (RT-163).
          const piece =
            made.length > 1
              ? `-${cutToBytes(String(file.name ?? k + 1), FILE_NAME_BYTES / 2)}`
              : '';
          entries.push({
            name: unique(
              used,
              base,
              exportExtension(extensionFor(blob.type), each.naming),
              `${piece}${suffix}`,
            ),
            blob,
            photoId,
            width,
            height,
            facts: facts(width, height),
            ...(asked ? { asked } : {}),
            ...(file.note ? { note: file.note } : {}),
            ...(lacks.length ? { smaller: lacks } : {}),
          });
        }
      }
      all.push(entries);
    }
    return all;
  });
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
  const several = photoIds.length > 1;
  const entries: ExportEntry[] = [];
  for (const [index, photoId] of photoIds.entries()) {
    const target = await openTarget(photoId);
    const how = { index, mark, used, several };
    const [made] = await photoFiles(target, [{ settings, how }]);
    entries.push(...made);
  }
  return entries;
}

/** The files of an export for a PDF, as one: a page each, as large as it is at the resolution asked. */
export async function pdfOf(
  entries: readonly ExportEntry[],
  { ppi, naming, metadata }: ExportSettings,
  used: Set<string> = new Set(),
): Promise<{ name: string; blob: Blob }> {
  // What is no picture (a video, a PDF of its own) is no page.
  const pages = entries.filter(({ blob }) => blob.type === 'image/jpeg');
  const [first] = pages;
  if (!first) throw new Error('None of them makes a page.');
  const images = await Promise.all(
    pages.map(async ({ blob, width, height }) => {
      const scale = photoPageScale(width, height, ppi);
      const [pageWidth, pageHeight] = [width * scale, height * scale];
      return {
        image: {
          jpeg: new Uint8Array(await blob.arrayBuffer()),
          width,
          height,
        },
        place: {
          pageWidth,
          pageHeight,
          x: 0,
          y: 0,
          width: pageWidth,
          height: pageHeight,
        },
      };
    }),
  );
  const { facts } = first;
  return {
    name: unique(
      used,
      exportFileName(naming, facts, 0),
      exportExtension('pdf', naming),
    ),
    // The document says it too, not only the pictures in it.
    blob: await withInfo(
      writePdf(images),
      infoOfAll(pages.map(({ facts }) => exportedInfo(facts.info, metadata))),
      metadata === 'none' ? [] : await loadKeywordList(),
    ),
  };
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
  if (settings.format === 'pdf') {
    return { ...(await pdfOf(entries, settings)), files, ...said };
  }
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
    void rememberExportSettings(settings);
    if (!(await saver().save(blob, name))) {
      toast.close(progress);
      return exported;
    }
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
