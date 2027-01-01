import {
  type ClippingPath,
  clippingPathOf,
  readSwatchFile,
  type Size,
  type SwatchEntry,
} from '@photo/engine';
import { byPath, inPickedFolder, OPENABLE_EXTENSIONS } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';
import {
  createPhoto,
  isFontFile,
  isProjectFile,
  type OpenedSmaller,
  openProject,
  type Photo,
  PROJECT_EXTENSION,
  rememberProjectPlace,
  setPhotoOrigin,
  tellOpenedSmaller,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { isAudioFile } from '../../../shared/lib/audio';
import { extensionFor, shortenMiddle } from '../../../shared/lib/format';
import {
  isAvif,
  isHeic,
  isRaw,
  isSupportedImage,
  OPENABLE_IMAGE_ACCEPT,
  RAW_EXTENSIONS,
} from '../../../shared/lib/image';
import { isLutFile } from '../../../shared/lib/lut-file';
import { pickFiles } from '../../../shared/lib/pick-files';
import { rawToPng } from '../../../shared/lib/raw';
import { isVideoFile } from '../../../shared/lib/video-frames';
import { documents, photoSources } from '../../../shared/platform';
import {
  decodedToPng,
  isDecodedHere,
  OTHER_EXTENSIONS,
} from '../lib/decoded-file';
import { heifToPicture } from '../lib/heic';
import { versionProblem } from '../lib/version-problem';
import { openAudioFiles } from './open-audio';
import { openClipping } from './open-clipping';
import { isDwgFile, isDxfFile, openDxfFiles, tellDwg } from './open-dxf';
import { openFontFiles } from './open-font';
import { isPdfFile, openPdfFiles } from './open-pdf';
import { isPsdFile, openPsdFiles } from './open-psd';
import { announceSkipped, isSvgFile, openSvgFiles } from './open-svg';
import { openVideoFiles } from './open-video';

/** How long opening may take before it says so. */
const SLOW_OPEN_MS = 400;

let lutHandler: ((files: File[]) => unknown) | null = null;

/**
 * What `.cube` files opened do, set by the workspace: the LUTs go on the
 * photo shown, or among those the person keeps. Returns a function that
 * stops handling them.
 */
export function handleLutFiles(handler: (files: File[]) => unknown) {
  lutHandler = handler;
  return () => {
    if (lutHandler === handler) lutHandler = null;
  };
}

/** Gives the LUT files to the workspace once the photos are open. */
async function openLuts(files: File[]) {
  if (files.length) await lutHandler?.(files);
}

let pressHandler: ((file: File) => unknown) | null = null;

/**
 * What a printer's profile (.icc, .icm) opened does, set by the editor's
 * screen: the photo shown is for that printer. Returns a function that
 * stops handling them.
 */
export function handlePressFiles(handler: (file: File) => unknown) {
  pressHandler = handler;
  return () => {
    if (pressHandler === handler) pressHandler = null;
  };
}

let trackHandler: ((files: File[]) => unknown) | null = null;

/** A tracklog a phone or a GPS logger kept. */
const isTrackFile = (file: File) => /\.gpx$/i.test(file.name);

/**
 * What tracklogs (.gpx) opened do, set by Home: its map shows them, to
 * place photos by. Returns a function that stops handling them.
 */
export function handleTrackFiles(handler: (files: File[]) => unknown) {
  trackHandler = handler;
  return () => {
    if (trackHandler === handler) trackHandler = null;
  };
}

let libraryHandler: ((files: File[]) => unknown) | null = null;

/**
 * What a library's file opened does, set by the workspace: what it holds
 * comes into the library here. Returns a function that stops handling them.
 */
export function handleLibraryFiles(handler: (files: File[]) => unknown) {
  libraryHandler = handler;
  return () => {
    if (libraryHandler === handler) libraryHandler = null;
  };
}

/** A library kept as a file: of colors and styles, or of photos. */
export const isLibraryFile = (file: File) =>
  /\.toollyst-(library|photos)$/i.test(file.name);

/** A printer's profile. */
export const isPressFile = (file: File) => /\.(icc|icm)$/i.test(file.name);

/** Gives a printer's profile, the last of them, to the screen once the photos are open. */
async function openPresses(files: File[]) {
  const file = files.at(-1);
  if (!file) return;
  if (pressHandler) {
    await pressHandler(file);
    return;
  }
  toast.add({
    type: 'info',
    title: translate('Open a photo first'),
    description: translate(
      'Then drop {name} again to see the photo as that printer prints it.',
      { name: shortenMiddle(file.name) },
    ),
  });
}

let brushHandler: ((files: File[]) => unknown) | null = null;

/**
 * What Photoshop brush files (.abr) opened do, set by the workspace: their
 * brushes come among the person's own. Returns a function that stops
 * handling them.
 */
export function handleBrushFiles(handler: (files: File[]) => unknown) {
  brushHandler = handler;
  return () => {
    if (brushHandler === handler) brushHandler = null;
  };
}

/** A Photoshop brush file. */
export const isBrushFile = (file: File) => /\.abr$/i.test(file.name);

let lensHandler: ((files: File[]) => unknown) | null = null;

/**
 * What lens profile files (.lcp) opened do, set by the workspace: their
 * lenses come among the person's own. Returns a function that stops
 * handling them.
 */
export function handleLensFiles(handler: (files: File[]) => unknown) {
  lensHandler = handler;
  return () => {
    if (lensHandler === handler) lensHandler = null;
  };
}

/** An Adobe lens profile. */
export const isLensFile = (file: File) => /\.lcp$/i.test(file.name);

let manyHandler: ((files: File[]) => void) | null = null;

/**
 * What a folder, or more photos than anyone opens at once, does, set by the
 * workspace: the photos are looked over and brought in, none opened.
 * Returns a function that stops handling them.
 */
export function handleManyPhotos(handler: (files: File[]) => void) {
  manyHandler = handler;
  return () => {
    if (manyHandler === handler) manyHandler = null;
  };
}

/** Dropped together, more photos than this are brought in rather than each opened. */
const MANY = 30;

let swatchHandler: ((swatches: SwatchEntry[]) => number) | null = null;

/**
 * What a swatch file (.ase, .aco, .css …) opened with photos does, set by the
 * workspace: add its swatches to the photo shown, saying how many came
 * in. Returns a function that stops handling them.
 */
export function handleSwatchFiles(
  handler: (swatches: SwatchEntry[]) => number,
) {
  swatchHandler = handler;
  return () => {
    if (swatchHandler === handler) swatchHandler = null;
  };
}

/** A file of swatches: Adobe Swatch Exchange, Photoshop swatches, or a style sheet or page with colors in it. An SVG opens as a picture. */
export const isSwatchFile = (file: File) =>
  /\.(ase|aco|css|scss|less|html?)$/i.test(file.name);

/** Gives each swatch file's swatches to the workspace once the photos are open. */
async function openSwatches(files: File[]) {
  for (const file of files) {
    const name = shortenMiddle(file.name);
    if (!swatchHandler || !usePhotoStore.getState().order.length) {
      toast.add({
        type: 'info',
        title: translate('Open a photo first'),
        description: translate(
          'Then drop {name} again to add its swatches to the photo.',
          { name },
        ),
      });
      continue;
    }
    const swatches = readSwatchFile(new Uint8Array(await file.arrayBuffer()));
    if (!swatches) {
      toast.add({
        type: 'error',
        title: translate('Couldn’t read {name}', { name }),
        description: translate('No colors were found in it.'),
      });
      continue;
    }
    const count = swatchHandler(swatches);
    toast.add({
      type: 'success',
      title:
        count === 0
          ? translate('The photo has these swatches already')
          : count === 1
            ? translate('1 swatch added')
            : translate('{count} swatches added', { count }),
    });
  }
}

/** Opens project files (.toollyst) with their layers. Returns their photo ids. */
async function openProjects(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const picked of files) {
    // Read whole as the device has it: a browser reads a picked file from the
    // disk as it goes, and nothing once a project is saved over it.
    const place = documents().placeOf(picked);
    const ref = await photoSources()
      .remember(picked)
      .catch(() => null);
    const found = ref && !place ? await photoSources().open(ref) : null;
    const file = found instanceof File ? found : picked;
    try {
      const id = await openProject(file, { from: file, ref });
      // Its photo is inside the project file: the work finds it there.
      setPhotoOrigin(id, { kind: 'file', file, ref });
      // Saved again (⌘S) where it came from, when the device allows.
      if (place) rememberProjectPlace(id, place);
      ids.push(id);
    } catch (error) {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", {
          name: shortenMiddle(file.name),
        }),
        description:
          versionProblem(error) ??
          translate('It is not a project file, or it is damaged.'),
      });
    }
  }
  return ids;
}

/**
 * Reads picture files as photos, not yet added, saying what it is doing
 * when it takes a while and which it couldn't open.
 */
async function readPhotos(list: File[]): Promise<{
  photos: Photo[];
  clippings: (ClippingPath | null)[];
  scaled: OpenedSmaller[];
}> {
  const supported = list.filter(isPhotoFile);
  const skipped = list.length - supported.length;
  if (skipped > 0) {
    toast.add({
      type: 'warning',
      title:
        skipped === 1
          ? translate('1 file skipped')
          : translate('{count} files skipped', { count: skipped }),
      description: translate(
        'Open JPEG, PNG, WebP, AVIF, HEIC, TIFF, OpenEXR, camera RAW, SVG, PSD, PDF, video or audio files.',
      ),
    });
  }

  const heic = supported.filter(isHeic).length;
  const raws = supported.filter(isRaw).length;
  // Converting takes a moment, and the first time loads the decoder.
  let busy = raws
    ? toast.add({
        type: 'loading',
        title:
          raws === 1
            ? translate('Developing the RAW photo…')
            : translate('Developing {count} RAW photos…', { count: raws }),
        timeout: 0,
      })
    : heic
      ? toast.add({
          type: 'loading',
          title:
            heic === 1
              ? translate('Converting the HEIC photo…')
              : translate('Converting {count} HEIC photos…', { count: heic }),
          timeout: 0,
        })
      : null;
  // Other photos open at once, unless they are many or very large.
  const slow =
    heic || raws
      ? undefined
      : setTimeout(() => {
          busy = toast.add({
            type: 'loading',
            title:
              supported.length === 1
                ? translate('Opening the photo…')
                : translate('Opening {count} photos…', {
                    count: supported.length,
                  }),
            timeout: 0,
          });
        }, SLOW_OPEN_MS);

  const photos: Photo[] = [];
  /** What each file is cut out by. */
  const clippings: (ClippingPath | null)[] = [];
  const scaled: OpenedSmaller[] = [];
  for (const file of supported) {
    const name = file.name || `pasted-photo.${extensionFor(file.type)}`;
    const heicFile = isHeic(file);
    const rawFile = isRaw(file);
    try {
      const { photo, original } = await readPhotoFile(file, name);
      // The file as the person has it (HEIC too): its work finds it again.
      setPhotoOrigin(photo.id, { kind: 'file', file });
      photos.push(photo);
      clippings.push(await clippingPathOf(file));
      if (original) scaled.push({ name, from: original, to: photo.source });
    } catch {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", {
          name: shortenMiddle(name),
        }),
        description: heicFile
          ? translate(
              'This HEIC photo couldn’t be converted. Check your connection, or try another photo.',
            )
          : rawFile
            ? translate(
                'This RAW photo couldn’t be developed. Check your connection, or open it in the app for Mac.',
              )
            : translate('The file may be damaged. Try another photo.'),
      });
    }
  }
  clearTimeout(slow);
  if (busy) toast.close(busy);
  return { photos, clippings, scaled };
}

/**
 * Opens picture files beside the photo shown, which stays in front: they
 * are among the open photos. Returns their ids.
 */
export async function openBeside(files: Iterable<File>): Promise<string[]> {
  const { photos, scaled } = await readPhotos([...files]);
  usePhotoStore.getState().addPhotos(photos, { open: 'behind' });
  tellOpenedSmaller(scaled);
  return photos.map((photo) => photo.id);
}

/**
 * Adds photos to the workspace and opens the last one. A `.cube` LUT file
 * among them goes on the photo shown, or among the LUTs kept; a project
 * file (.toollyst) opens as a photo with its layers, an SVG file as a
 * canvas with its drawing as layers (a DXF too), a Photoshop file (.psd) as a canvas
 * with its layers, a PDF as a canvas a page with its drawing as layers, a
 * video as a canvas with its clip; a sound goes on the photo shown, on its
 * video timeline, and a font file is held by it for its text; a tracklog
 * (.gpx) goes on Home's map, a lens profile (.lcp) among the person's
 * lenses. Returns the
 * new photo ids.
 */
export async function openPhotoFiles(files: Iterable<File>): Promise<string[]> {
  const all = [...files];
  const luts = all.filter(isLutFile);
  const brushFiles = all.filter(isBrushFile);
  if (brushFiles.length) await brushHandler?.(brushFiles);
  const lensFiles = all.filter(isLensFile);
  if (lensFiles.length) await lensHandler?.(lensFiles);
  const libraries = all.filter(isLibraryFile);
  if (libraries.length) await libraryHandler?.(libraries);
  const tracks = all.filter(isTrackFile);
  if (tracks.length) await trackHandler?.(tracks);
  const swatchFiles = all.filter(isSwatchFile);
  const presses = all.filter(isPressFile);
  const projects = all.filter(isProjectFile);
  const svgs = all.filter(isSvgFile);
  const drawings = all.filter(isDxfFile);
  const dwgs = all.filter(isDwgFile);
  if (dwgs.length) tellDwg(dwgs);
  const psds = all.filter(isPsdFile);
  const pdfs = all.filter(isPdfFile);
  const sounds = all.filter(isAudioFile);
  const fonts = all.filter(isFontFile);
  const videos = all.filter((file) => isVideoFile(file) && !isAudioFile(file));
  const list = all.filter(
    (file) =>
      !isLutFile(file) &&
      !isTrackFile(file) &&
      !isPressFile(file) &&
      !isLibraryFile(file) &&
      !isBrushFile(file) &&
      !isLensFile(file) &&
      !isSwatchFile(file) &&
      !isProjectFile(file) &&
      !isSvgFile(file) &&
      !isDxfFile(file) &&
      !isDwgFile(file) &&
      !isPsdFile(file) &&
      !isPdfFile(file) &&
      !isVideoFile(file) &&
      !isAudioFile(file) &&
      !isFontFile(file),
  );
  const opened = [
    ...(await openProjects(projects)),
    ...(await openSvgFiles(svgs)),
    ...(await openDxfFiles(drawings)),
    ...(await openPsdFiles(psds)),
    ...(await openPdfFiles(pdfs)),
    ...(await openVideoFiles(videos)),
  ];
  if (!list.length) {
    await openLuts(luts);
    await openPresses(presses);
    await openSwatches(swatchFiles);
    await openAudioFiles(sounds);
    await openFontFiles(fonts);
    return opened;
  }
  const { photos, clippings, scaled } = await readPhotos(list);
  usePhotoStore.getState().addPhotos(photos);
  for (const [i, { id }] of photos.entries()) openClipping(id, clippings[i]);
  tellOpenedSmaller(scaled);
  await openLuts(luts);
  await openPresses(presses);
  await openSwatches(swatchFiles);
  await openAudioFiles(sounds);
  await openFontFiles(fonts);
  return [...opened, ...photos.map((photo) => photo.id)];
}

/** A picture file the photo pipeline reads: JPEG, PNG, WebP, AVIF, HEIC, TIFF, OpenEXR, BMP, Targa, JPEG XL, JPEG 2000, DICOM or camera RAW. */
export const isPhotoFile = (file: File) =>
  isSupportedImage(file) || isHeic(file) || isDecodedHere(file) || isRaw(file);

/**
 * A picture file (`isPhotoFile`) read as a photo, not yet added: HEIC,
 * TIFF, OpenEXR and RAW converted first (TIFF, OpenEXR and a HEIC or AVIF
 * of more than 8 bits read at their own depth, which the photo keeps). `original` is its size when it was
 * too large for this device and came in smaller.
 */
export async function readPhotoFile(
  file: File,
  name = file.name,
): Promise<{ photo: Photo; original?: Size }> {
  const converted: {
    blob: Blob;
    original?: Size;
    bits?: number;
    skipped?: string[];
  } =
    isHeic(file) || isAvif(file)
      ? await heifToPicture(file)
      : isRaw(file)
        ? await rawToPng(file)
        : isDecodedHere(file)
          ? await decodedToPng(file)
          : { blob: file };
  // Its callers tell the person, once for all the files they read.
  const { photo, original } = await createPhoto(
    converted.blob,
    name,
    undefined,
    {
      quiet: true,
      original: converted.original,
      bits: converted.bits,
    },
  );
  announceSkipped(name, converted.skipped ?? []);
  return { photo, ...(original ? { original } : {}) };
}

/** Photo files (`isPhotoFile`) by their names. */
export const PHOTO_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.heic',
  '.heif',
  '.tif',
  '.tiff',
  '.exr',
  ...OTHER_EXTENSIONS,
  ...RAW_EXTENSIONS,
];

/**
 * Opens the system file picker: the device's own where picking lets it
 * find the photos again (a browser's file handles), else a file input
 * without needing one in the page. `projects` offers project files
 * (.toollyst) too, for opening rather than picking a photo again.
 */
export async function pickPhotoFiles({
  multiple = true,
  projects = false,
}: {
  multiple?: boolean;
  projects?: boolean;
} = {}): Promise<File[]> {
  try {
    const picked = await photoSources().pick({
      extensions: projects
        ? [...OPENABLE_EXTENSIONS, PROJECT_EXTENSION]
        : OPENABLE_EXTENSIONS,
      multiple,
    });
    if (picked) return picked;
  } catch {
    // The device's picker failed: the page's own still works.
  }
  return pickFiles({
    accept: projects
      ? `${OPENABLE_IMAGE_ACCEPT},${PROJECT_EXTENSION}`
      : OPENABLE_IMAGE_ACCEPT,
    multiple,
  });
}

/**
 * The photos of a folder the person picks (Lightroom's Import from a
 * folder), in its subfolders too when `subfolders`: the device's folder
 * picker where picking lets it find them again, else the page's folder
 * input. Empty when they cancel.
 */
export async function pickPhotoFolder({
  subfolders = true,
}: {
  subfolders?: boolean;
} = {}): Promise<File[]> {
  const options = { extensions: PHOTO_EXTENSIONS, subfolders };
  try {
    const picked = await photoSources().pickFolder(options);
    if (picked) return picked;
  } catch {
    // The device's picker failed: the page's own still works.
  }
  const files = await pickFiles({ accept: '', multiple: true, folder: true });
  return files
    .filter((file) => inPickedFolder(file.webkitRelativePath, options))
    .sort((a, b) => byPath(a.webkitRelativePath, b.webkitRelativePath));
}

export async function openPhotosFromPicker(): Promise<string[]> {
  const files = await pickPhotoFiles({ projects: true });
  return files.length ? openPhotoFiles(files) : [];
}

/**
 * Opens the files of a drop. Call it in the drop event: the device hands
 * out what finds them again (a browser's file handles) only then. What is
 * in a folder, and its subfolders, is brought in: its photos to look over,
 * its LUTs among those kept.
 */
export async function openDroppedFiles(
  transfer: DataTransfer,
): Promise<string[]> {
  const loose = [...transfer.files];
  const files = await photoSources()
    .dropped(transfer)
    .catch(() => loose);
  const inFolders = files.filter((file) => file.webkitRelativePath);
  const photos = files.filter(isPhotoFile);
  if (!manyHandler || (!inFolders.length && photos.length <= MANY)) {
    return openPhotoFiles(files);
  }
  if (photos.length) manyHandler(photos);
  const luts = files.filter(isLutFile);
  await openLuts(luts);
  if (!photos.length && !luts.length && inFolders.length === files.length) {
    toast.add({
      type: 'info',
      title: translate('Nothing in this folder opens here'),
      description: translate('Photos and .cube LUTs come in from a folder.'),
    });
  }
  // What else was dropped beside the folder opens as it always does.
  const others = files.filter(
    (file) =>
      !file.webkitRelativePath && !isPhotoFile(file) && !isLutFile(file),
  );
  return others.length ? openPhotoFiles(others) : [];
}
