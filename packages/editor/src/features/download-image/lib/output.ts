import { animationOf, artboardsOf, bitsRender, timelineOf } from '@photo/doc';
import {
  lockPdf,
  type PdfLock,
  pdfxFor,
  renderEngine,
  withDensity,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import {
  computedPhoto,
  failureSaid,
  inkedPhoto,
  notDrawn,
  notDrawnSaid,
  outputOf,
  type Photo,
  projectFile,
  renderDocumentFiles,
  usePhotoStore,
} from '../../../entities/photo';
import { loadKeywordList } from '../../../entities/work';
import { translate } from '../../../shared/i18n';
import { fileWithoutPlace } from '../../../shared/lib/file-place';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { settled } from '../../../shared/lib/settling';
import {
  allSaid,
  fileLayerSaid,
  pdfxPageSmaller,
  type Smaller,
} from '../../../shared/lib/smaller';
import { createZip } from '../../../shared/lib/zip';
import { saver } from '../../../shared/platform';
import { animationFile } from './animation';
import { withClipping } from './clipping';
import { cmykFile, cmykPdfFile } from './cmyk';
import { withInfo } from './file-info';
import { psdFile } from './psd';
import {
  bitsSettingsFor,
  type ImageFormat,
  madeFileFor,
  type SaveFor,
} from './save-for';
import { sliceFiles } from './slices';
import { standInSaid } from './stand-in';
import { swatchFile } from './swatches';
import { pieceFileName, tileFileName } from './tiles';
import { type Making, timelineFile } from './timeline';
import { versionFiles } from './versions';

/** A JPEG, PNG or TIFF saying it is `ppi` pixels an inch; the file as it was otherwise. */
async function withResolution(blob: Blob, ppi: number | undefined) {
  if (!ppi || !['image/jpeg', 'image/png', 'image/tiff'].includes(blob.type)) {
    return blob;
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return new Blob([withDensity(bytes, blob.type, ppi)], { type: blob.type });
}

/**
 * Puts what the person said about the photo in a file (XMP), as Lightroom
 * does, and its resolution, as Photoshop's Image Size.
 */
async function finisherOf(photo: Photo) {
  const keywordList = await loadKeywordList();
  return async (blob: Blob) =>
    withResolution(
      await withInfo(blob, photo.info, keywordList),
      photo.layout?.ppi,
    );
}

/**
 * The photo as a vector file, full size: shapes and paths on top stay
 * vectors, the rest goes in as pictures (the engine's `vectorPlan`). A
 * PDF has a page, or a page per artboard; SVG is one file, or a ZIP of a
 * file per artboard.
 */
async function vectorFileOf(
  photoId: string,
  format: 'svg' | 'pdf' | 'pdfx',
): Promise<{ blob: Blob; name: string }> {
  const latest = await computedPhoto(photoId);
  const base = stripExtension(latest.photo.name);
  // Pages as big as the document's resolution makes them, when it has one.
  const ppi = latest.photo.layout?.ppi;
  // What was said about it goes in the file, as in its pictures.
  const said = async (blob: Blob) =>
    withInfo(blob, latest.photo.info, await loadKeywordList());
  // Spot colors on plates of their own, drawn apart so they are known.
  const pdf = async (pdfx?: ReturnType<typeof pdfxFor>) =>
    said(
      (await inkedPhoto(latest.photo, (id, spots, trap) =>
        renderEngine.vectorPdf(id, pdfx, ppi, spots, trap),
      )) ?? (await renderEngine.vectorPdf(photoId, pdfx, ppi)),
    );
  if (format === 'pdf') {
    return {
      blob: await pdf(),
      name: `${base}.pdf`,
    };
  }
  if (format === 'pdfx') {
    const { photo } = latest;
    const pdfx = pdfxFor(
      photo.layout?.color,
      photo.info?.title || base,
      Date.now(),
      { bleed: photo.layout?.bleed },
    );
    return {
      blob: await pdf(pdfx),
      name: `${base}-x4.pdf`,
    };
  }
  const pages = await renderEngine.svg(photoId);
  if (pages.length === 1) return { blob: pages[0].blob, name: `${base}.svg` };
  const blob = await createZip(
    pages.map((page, index) => ({
      name: pieceFileName(base, index, 'svg', page.name),
      blob: page.blob,
    })),
  );
  return { blob, name: `${base}.zip` };
}

/** Bits a sample an image file can be asked for. */
export type FileBits = 8 | 16 | 32;

let bitsRuns = 0;

/**
 * The photo's image at `bits` a sample, made again from its layers (doc's
 * `bitsRender`): its own file in its format when that holds them, else
 * TIFF; its artboards' or split's files as a ZIP, at full size as
 * Download saves them. Not a video, an animation or a PDF: those are
 * not images of a bit depth.
 */
async function filesAtBits(
  latest: Awaited<ReturnType<typeof computedPhoto>>,
  saveFor: SaveFor,
  bits: FileBits,
  finished: (blob: Blob) => Promise<Blob>,
): Promise<{ blob: Blob; name: string }> {
  const { photo, results } = latest;
  const not = timelineOf(photo)
    ? 'its video'
    : animationOf(photo)
      ? 'its animation'
      : results?.document
        ? 'a PDF'
        : null;
  if (not) {
    throw new Error(`This photo saves ${not}; bits is for image files.`);
  }
  const pieces = Boolean(results?.tiles?.length);
  const { own, resize } = bitsSettingsFor(photo, pieces ? 'original' : saveFor);
  bitsRuns += 1;
  const files = await renderDocumentFiles(
    `bits:${bitsRuns}`,
    photo.source.blob,
    bitsRender(photo, bits, {
      own,
      sourceType: photo.source.blob.type,
      ...(resize ? { resize } : {}),
    }),
    { photoId: photo.id },
  );
  const base = stripExtension(photo.name);
  const named = (index: number) =>
    pieces
      ? pieceFileName(
          base,
          index,
          extensionFor(files[index].blob.type),
          files[index].name,
        )
      : `${base}-output.${extensionFor(files[index].blob.type)}`;
  if (files.length === 1) {
    return { blob: await finished(files[0].blob), name: named(0) };
  }
  const blob = await createZip(
    await Promise.all(
      files.map(async (file, index) => ({
        name: named(index),
        blob: await finished(file.blob),
      })),
    ),
  );
  return { blob, name: `${base}.zip` };
}

/** Saves the photo as an SVG file, or a ZIP of one per artboard. */
export async function downloadSvg(photoId: string) {
  try {
    const { blob, name, smaller } = await holdingLeave('export', () =>
      exportedFile(photoId, 'original', 'svg'),
    );
    if (!(await saver().save(blob, name)) || !smaller) return;
    toast.add({
      type: 'info',
      title: translate('Saved, not quite as asked'),
      description: smaller.said,
      timeout: 8000,
    });
  } catch (error) {
    toast.add({
      type: 'error',
      title: translate('Couldn’t export the photo'),
      description: failureSaid(error, translate('Try again.')),
      timeout: 6000,
    });
  }
}

/**
 * The finished file of a photo, as Download makes it, with its name: its
 * video when it has a timeline (`mp4`, or a `gif` of it), its animation
 * when it has frames (`gif`, `apng`), the PDF when it makes one, every file of a split output (or of its
 * artboards) as one ZIP, else the image as made for `saveFor`; with
 * `format` `svg`, the SVG Download as SVG makes (a ZIP of one per
 * artboard), with `pdf` the same as a vector PDF (a page the size of the
 * photo, or of each artboard), with `project` the project file
 * (.toollyst) Save project makes, with `psd` a Photoshop file of its
 * layers (at `bits` a channel when given, else its output layer's bit
 * depth), with `comps` a ZIP of the file of each layer comp, with
 * `sets` a ZIP of the file of each data set, and with
 * `ase` its swatches as Adobe Swatch Exchange, with `cmyk` the image as a
 * CMYK TIFF separated for its color settings' press, with `pdfx` the
 * vector PDF as PDF/X-4 for that press (Illustrator's preset), with
 * `pdfx1a` the image flattened and separated as PDF/X-1a; with an image type
 * (`image/png`…) the image in that format. With `bits` (no `format`, or
 * `psd`), its image files at that many bits a sample (`filesAtBits`). For an agent
 * that asks for the result, and the export sheet. `smaller` says why the
 * file came out smaller than asked, when it did (a size limit that shrank
 * it, a PDF/X page past 200 inches, a video larger than the encoder
 * makes), and which layers couldn't be drawn and aren't in it: the caller
 * tells the person and the agent, never in silence.
 * With `place` false (a file for an AI the person keeps it from), nothing
 * in it says where the photos were taken, in any format: a project file
 * leaves out what is said of the place and blanks it in the photos it
 * carries, and every other file (each file of a ZIP) has it blanked
 * (`fileWithoutPlace`). Most are drawn and carry none, but an unedited
 * photo's file is the one the person opened, and a PSD carries the files
 * placed on it.
 */
export async function exportedFile(
  photoId: string,
  saveFor: SaveFor = 'original',
  format: ExportFormat | null = null,
  bits?: FileBits,
  {
    place = true,
    several = false,
    answers = true,
    lock,
    signal,
    onFrame,
  }: {
    place?: boolean;
    /** What models drew for the layers goes into a project file (`projectFile`). */
    answers?: boolean;
    /** Locks a PDF (`format: 'pdf'`) with a password. */
    lock?: PdfLock;
    /** One of several photos' files: what is said names the photo. */
    several?: boolean;
  } & Making = {},
): Promise<ExportedFile> {
  if (bits !== undefined && format && format !== 'psd') {
    throw new Error(
      'bits is for the image file or psd: leave format null, or ask for psd.',
    );
  }
  // What the hand did and the photo doesn't have yet is in the file too.
  await settled(photoId);
  if (format === 'project') {
    const project = await projectFile(photoId, { place, answers });
    const smaller = standInSaid(photoId);
    return smaller ? { ...project, smaller } : project;
  }
  const made = await madeFile(photoId, saveFor, format, bits, {
    signal,
    onFrame,
  });
  // Layer comps, data sets and slices draw their own; swatches draw nothing.
  const smaller = ['comps', 'sets', 'slices', 'ase'].includes(format ?? '')
    ? made.smaller
    : allSaid(
        notDrawnSaid(notDrawn(photoId), { photos: several }),
        made.smaller,
        standInSaid(photoId),
      );
  const file = smaller ? { ...made, smaller } : made;
  const kept = place ? file.blob : await fileWithoutPlace(file.blob);
  const photo = usePhotoStore.getState().photos[photoId];
  const blob = photo ? await withClipping(photo, kept) : kept;
  return {
    ...file,
    blob: lock && format === 'pdf' ? await lockPdf(blob, lock) : blob,
  };
}

/** What `exportedFile` can be asked for besides the image as it saves. */
type ExportFormat =
  | 'svg'
  | 'pdf'
  | 'pdfx'
  | 'project'
  | 'psd'
  | 'gif'
  | 'apng'
  | 'mp4'
  | 'comps'
  | 'sets'
  | 'slices'
  | 'ase'
  | 'cmyk'
  | 'pdfx1a'
  | ImageFormat;

type ExportedFile = {
  blob: Blob;
  name: string;
  missing?: string[];
  smaller?: Smaller;
};

/** The file `exportedFile` makes, before a place is kept from it. */
async function madeFile(
  photoId: string,
  saveFor: SaveFor,
  format: Exclude<ExportFormat, 'project'> | null,
  bits: FileBits | undefined,
  making: Making,
): Promise<ExportedFile> {
  if (format === 'svg' || format === 'pdf' || format === 'pdfx') {
    const file = await vectorFileOf(photoId, format);
    const smaller = format === 'pdfx' ? pdfxSmallerOf(photoId) : undefined;
    return smaller ? { ...file, smaller } : file;
  }
  if (format === 'comps') return versionFiles(photoId, 'comp');
  if (format === 'sets') return versionFiles(photoId, 'row');
  if (format === 'slices') return sliceFiles(photoId);
  if (format === 'ase') return swatchFile(photoId);
  if (format === 'psd') return psdFile(photoId, bits);
  if (format === 'mp4') return timelineFile(photoId, 'mp4', making);
  if (format === 'gif' || format === 'apng') {
    const photo = usePhotoStore.getState().photos[photoId];
    // A GIF of the video, when the photo has a timeline and no frames.
    if (format === 'gif' && photo && !animationOf(photo) && timelineOf(photo)) {
      return timelineFile(photoId, 'gif', making);
    }
    return animationFile(photoId, format, making);
  }
  const latest = await computedPhoto(photoId);
  if (bits !== undefined) {
    return filesAtBits(latest, saveFor, bits, await finisherOf(latest.photo));
  }
  // A photo with a video timeline saves its video, and one with frames its
  // animation, as Photoshop's does.
  if (!format && timelineOf(latest.photo)) {
    return timelineFile(photoId, undefined, making);
  }
  if (!format && animationOf(latest.photo)) {
    return animationFile(photoId, undefined, making);
  }
  const base = stripExtension(latest.photo.name);
  if (format === 'cmyk') {
    const output = outputOf(latest.photo, latest.results).blob;
    return {
      blob: await cmykFile(latest.photo, output, saveFor),
      name: `${base}-cmyk.tif`,
    };
  }
  if (format === 'pdfx1a') {
    const output = outputOf(latest.photo, latest.results);
    const smaller = pdfxPageSmaller(output, latest.photo.layout?.ppi ?? 72);
    return {
      blob: await cmykPdfFile(
        latest.photo,
        output.blob,
        saveFor,
        latest.photo.info?.title || base,
      ),
      name: `${base}-x1a.pdf`,
      ...(smaller ? { smaller } : {}),
    };
  }
  // What the photo's file layer said of its output (a size limit …).
  const said = latest.results?.note
    ? { smaller: fileLayerSaid(latest.results.note) }
    : {};
  const document = latest.results?.document;
  if (document) {
    return {
      blob: document.blob,
      name: `${base}.${extensionFor(document.blob.type)}`,
      ...said,
    };
  }
  const finished = await finisherOf(latest.photo);
  const tiles = latest.results?.tiles ?? [];
  // One artboard is the file on its own.
  if (tiles.length === 1) {
    return {
      blob: await finished(tiles[0].blob),
      name: tileFileName(base, 0, tiles[0]),
      ...said,
    };
  }
  if (tiles.length > 1) {
    const blob = await createZip(
      await Promise.all(
        tiles.map(async (tile, index) => ({
          name: tileFileName(base, index, tile),
          blob: await finished(tile.blob),
        })),
      ),
    );
    return { blob, name: `${base}.zip`, ...said };
  }
  const output = outputOf(latest.photo, latest.results).blob;
  const made = await madeFileFor(
    latest.photo,
    output,
    saveFor,
    format ?? undefined,
  );
  const blob = await finished(made.blob);
  return {
    blob,
    name: `${base}-output.${extensionFor(blob.type)}`,
    // Made again here, its own note; the output itself, the output's.
    ...(made.note
      ? { smaller: fileLayerSaid(made.note) }
      : made.blob === output
        ? said
        : {}),
  };
}

/**
 * A photo's PDF/X when a page of it (an artboard, or the picture) is past
 * the 200 inches a side PDF/X holds, and drawn smaller.
 */
function pdfxSmallerOf(photoId: string): Smaller | undefined {
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) return undefined;
  const pages = artboardsOf(photo)?.boards ?? [
    outputOf(photo, results[photoId]),
  ];
  for (const page of pages) {
    const smaller = pdfxPageSmaller(page, photo.layout?.ppi);
    if (smaller) return smaller;
  }
  return undefined;
}
