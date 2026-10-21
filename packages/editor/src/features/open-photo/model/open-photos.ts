import {
  type Lut,
  readSwatchFile,
  type Size,
  type SwatchEntry,
} from '@photo/engine';
import { byPath, inPickedFolder } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';
import {
  createPhoto,
  isProjectFile,
  openProject,
  type Photo,
  PROJECT_EXTENSION,
  rememberProjectPlace,
  setPhotoOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { deviceTitle, hostWords } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import { isAudioFile } from '../../../shared/lib/audio';
import {
  extensionFor,
  formatDimensions,
  shortenMiddle,
} from '../../../shared/lib/format';
import {
  isHeic,
  isRaw,
  isSupportedImage,
  OPENABLE_IMAGE_ACCEPT,
  RAW_EXTENSIONS,
} from '../../../shared/lib/image';
import { isLutFile, lutFromFile } from '../../../shared/lib/lut-file';
import { pickFiles } from '../../../shared/lib/pick-files';
import { rawToPng } from '../../../shared/lib/raw';
import { isVideoFile } from '../../../shared/lib/video-frames';
import { documents, photoSources } from '../../../shared/platform';
import { heicToJpeg } from '../lib/heic';
import { isTiff, tiffToPng } from '../lib/tiff';
import { openAudioFiles } from './open-audio';
import { isFontFile, openFontFiles } from './open-font';
import { isPdfFile, openPdfFiles } from './open-pdf';
import { isPsdFile, openPsdFiles } from './open-psd';
import { isSvgFile, openSvgFiles } from './open-svg';
import { openVideoFiles } from './open-video';

/** How long opening may take before it says so. */
const SLOW_OPEN_MS = 400;

let lutHandler: ((lut: Lut) => void) | null = null;

/**
 * What a `.cube` file opened with photos does, set by the workspace: put the
 * LUT on the photos. Returns a function that stops handling them.
 */
export function handleLutFiles(handler: (lut: Lut) => void) {
  lutHandler = handler;
  return () => {
    if (lutHandler === handler) lutHandler = null;
  };
}

/** Gives each LUT file to the workspace once the photos are open. */
async function openLuts(files: File[]) {
  for (const file of files) {
    if (!lutHandler || !usePhotoStore.getState().order.length) {
      toast.add({
        type: 'info',
        title: translate('Open a photo first'),
        description: translate(
          'Then drop {name} again to put its colors on the photo.',
          { name: shortenMiddle(file.name) },
        ),
      });
      continue;
    }
    try {
      lutHandler(await lutFromFile(file));
    } catch (error) {
      toast.add({
        type: 'error',
        title: translate('Couldn’t read {name}', {
          name: shortenMiddle(file.name),
        }),
        description:
          error instanceof Error
            ? error.message
            : translate('It is not a .cube file.'),
      });
    }
  }
}

let swatchHandler: ((swatches: SwatchEntry[]) => number) | null = null;

/**
 * What a swatch file (.ase, .aco) opened with photos does, set by the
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

/** A swatch file: Adobe Swatch Exchange or Photoshop swatches. */
export const isSwatchFile = (file: File) => /\.(ase|aco)$/i.test(file.name);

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
        description: translate('It is not a swatch file (.ase or .aco).'),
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
  for (const file of files) {
    try {
      const id = await openProject(file, { from: file });
      // Its photo is inside the project file: the work finds it there.
      setPhotoOrigin(id, { kind: 'file', file });
      // Saved again (⌘S) where it came from, when the device allows.
      const place = documents().placeOf(file);
      if (place) rememberProjectPlace(id, place);
      ids.push(id);
    } catch (error) {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", {
          name: shortenMiddle(file.name),
        }),
        description:
          error instanceof Error && /newer version/.test(error.message)
            ? translate(
                'It was saved by a newer version of the app. Update the app to open it.',
              )
            : translate('It is not a project file, or it is damaged.'),
      });
    }
  }
  return ids;
}

/**
 * Adds photos to the workspace and opens the last one. A `.cube` LUT file
 * among them goes on the photos; a project file (.toollyst) opens as a
 * photo with its layers, an SVG file as a canvas with its drawing as
 * layers, a Photoshop file (.psd) as a canvas with its layers, a PDF as a
 * canvas a page with its drawing as layers, a video as a canvas with its
 * clip; a sound goes on the photo shown, on its video timeline, and a font
 * file is held by it for its text. Returns
 * the new photo ids.
 */
export async function openPhotoFiles(files: Iterable<File>): Promise<string[]> {
  const all = [...files];
  const luts = all.filter(isLutFile);
  const swatchFiles = all.filter(isSwatchFile);
  const projects = all.filter(isProjectFile);
  const svgs = all.filter(isSvgFile);
  const psds = all.filter(isPsdFile);
  const pdfs = all.filter(isPdfFile);
  const sounds = all.filter(isAudioFile);
  const fonts = all.filter(isFontFile);
  const videos = all.filter((file) => isVideoFile(file) && !isAudioFile(file));
  const list = all.filter(
    (file) =>
      !isLutFile(file) &&
      !isSwatchFile(file) &&
      !isProjectFile(file) &&
      !isSvgFile(file) &&
      !isPsdFile(file) &&
      !isPdfFile(file) &&
      !isVideoFile(file) &&
      !isAudioFile(file) &&
      !isFontFile(file),
  );
  const opened = [
    ...(await openProjects(projects)),
    ...(await openSvgFiles(svgs)),
    ...(await openPsdFiles(psds)),
    ...(await openPdfFiles(pdfs)),
    ...(await openVideoFiles(videos)),
  ];
  if (!list.length) {
    await openLuts(luts);
    await openSwatches(swatchFiles);
    await openAudioFiles(sounds);
    await openFontFiles(fonts);
    return opened;
  }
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
        'Open JPEG, PNG, WebP, AVIF, HEIC, TIFF, camera RAW, SVG, PSD, PDF, video or audio files.',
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
  const scaled: Scaled[] = [];
  for (const file of supported) {
    const name = file.name || `pasted-photo.${extensionFor(file.type)}`;
    const heicFile = isHeic(file);
    const rawFile = isRaw(file);
    try {
      const { photo, original } = await readPhotoFile(file, name);
      // The file as the person has it (HEIC too): its work finds it again.
      setPhotoOrigin(photo.id, { kind: 'file', file });
      photos.push(photo);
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
  usePhotoStore.getState().addPhotos(photos);
  if (scaled.length) announceScaled(scaled);
  await openLuts(luts);
  await openSwatches(swatchFiles);
  await openAudioFiles(sounds);
  await openFontFiles(fonts);
  return [...opened, ...photos.map((photo) => photo.id)];
}

/** A picture file the photo pipeline reads: JPEG, PNG, WebP, AVIF, HEIC, TIFF or camera RAW. */
export const isPhotoFile = (file: File) =>
  isSupportedImage(file) || isHeic(file) || isTiff(file) || isRaw(file);

/**
 * A picture file (`isPhotoFile`) read as a photo, not yet added: HEIC,
 * TIFF and RAW converted first. `original` is its size when it was too
 * large for this device and came in smaller.
 */
export async function readPhotoFile(
  file: File,
  name = file.name,
): Promise<{ photo: Photo; original?: Size }> {
  const converted = isHeic(file)
    ? await heicToJpeg(file)
    : isRaw(file)
      ? await rawToPng(file)
      : isTiff(file)
        ? await tiffToPng(file)
        : { blob: file };
  const { photo, original } = await createPhoto(converted.blob, name);
  const from = converted.original ?? original;
  return { photo, ...(from ? { original: from } : {}) };
}

type Scaled = { name: string; from: Size; to: Size };

const dimensions = ({ width, height }: Size) => formatDimensions(width, height);

/**
 * Photos larger than this browser can edit open at the largest size it can,
 * as photo apps do on phones. Said once, so the smaller download is expected.
 */
function announceScaled(scaled: Scaled[]) {
  const [first] = scaled;
  toast.add({
    type: 'info',
    title:
      scaled.length === 1
        ? translate('Opened at a smaller size')
        : translate('{count} photos opened at a smaller size', {
            count: scaled.length,
          }),
    description:
      scaled.length === 1
        ? translate(
            '{name} is {from}. {device} edits it at {to}, and saves it at that size.',
            {
              name: shortenMiddle(first.name),
              from: dimensions(first.from),
              device: translate(deviceTitle()),
              to: dimensions(first.to),
            },
          )
        : translate(
            'They are larger than {device} can edit, so they are edited and saved at the largest size it can.',
            { device: translate(hostWords().device) },
          ),
    timeout: 8000,
  });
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
  ...RAW_EXTENSIONS,
];

/** What the pickers offer: every file that opens. */
const OPENABLE_EXTENSIONS = [
  ...PHOTO_EXTENSIONS,
  '.svg',
  '.psd',
  '.mp4',
  '.m4v',
  '.mov',
  '.webm',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.ogg',
  '.flac',
  '.ttf',
  '.otf',
  '.woff',
  '.woff2',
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
 * out what finds them again (a browser's file handles) only then.
 */
export function openDroppedFiles(transfer: DataTransfer): Promise<string[]> {
  return photoSources()
    .dropped(transfer)
    .catch(() => [...transfer.files])
    .then(openPhotoFiles);
}
