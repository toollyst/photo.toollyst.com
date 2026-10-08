import type { Lut, Size } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import {
  createPhoto,
  isProjectFile,
  openProject,
  type Photo,
  rememberProjectPlace,
  usePhotoStore,
} from '../../../entities/photo';
import { deviceTitle, hostWords } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import {
  extensionFor,
  formatDimensions,
  shortenMiddle,
} from '../../../shared/lib/format';
import {
  isHeic,
  isSupportedImage,
  OPENABLE_IMAGE_ACCEPT,
} from '../../../shared/lib/image';
import { isLutFile, lutFromFile } from '../../../shared/lib/lut-file';
import { documents } from '../../../shared/platform';

import { heicToJpeg } from '../lib/heic';
import { isPsdFile, openPsdFiles } from './open-psd';
import { isSvgFile, openSvgFiles } from './open-svg';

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

/** Opens project files (.toollyst) with their layers. Returns their photo ids. */
async function openProjects(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    try {
      const id = await openProject(file);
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
 * layers, a Photoshop file (.psd) as a canvas with its layers. Returns the
 * new photo ids.
 */
export async function openPhotoFiles(files: Iterable<File>): Promise<string[]> {
  const all = [...files];
  const luts = all.filter(isLutFile);
  const projects = all.filter(isProjectFile);
  const svgs = all.filter(isSvgFile);
  const psds = all.filter(isPsdFile);
  const list = all.filter(
    (file) =>
      !isLutFile(file) &&
      !isProjectFile(file) &&
      !isSvgFile(file) &&
      !isPsdFile(file),
  );
  const opened = [
    ...(await openProjects(projects)),
    ...(await openSvgFiles(svgs)),
    ...(await openPsdFiles(psds)),
  ];
  if (!list.length) {
    await openLuts(luts);
    return opened;
  }
  const supported = list.filter(
    (file) => isSupportedImage(file) || isHeic(file),
  );
  const skipped = list.length - supported.length;
  if (skipped > 0) {
    toast.add({
      type: 'warning',
      title:
        skipped === 1
          ? translate('1 file skipped')
          : translate('{count} files skipped', { count: skipped }),
      description: translate('Open JPEG, PNG, WebP, HEIC, SVG or PSD files.'),
    });
  }

  const heic = supported.filter(isHeic).length;
  // Converting takes a moment, and the first time loads the decoder.
  let busy = heic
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
  const slow = heic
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
    try {
      const converted = heicFile ? await heicToJpeg(file) : { blob: file };
      const { photo, original } = await createPhoto(converted.blob, name);
      photos.push(photo);
      const from = converted.original ?? original;
      if (from) scaled.push({ name, from, to: photo.source });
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
          : translate('The file may be damaged. Try another photo.'),
      });
    }
  }
  clearTimeout(slow);
  if (busy) toast.close(busy);
  usePhotoStore.getState().addPhotos(photos);
  if (scaled.length) announceScaled(scaled);
  await openLuts(luts);
  return [...opened, ...photos.map((photo) => photo.id)];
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

/** Opens the system file picker without needing an input in the page. */
export function pickPhotoFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = OPENABLE_IMAGE_ACCEPT;
    input.addEventListener('change', () => resolve([...(input.files ?? [])]), {
      once: true,
    });
    input.addEventListener('cancel', () => resolve([]), { once: true });
    input.click();
  });
}

export async function openPhotosFromPicker(): Promise<string[]> {
  const files = await pickPhotoFiles();
  return files.length ? openPhotoFiles(files) : [];
}
