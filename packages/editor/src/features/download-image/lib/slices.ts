import {
  ARTBOARDS_TOOL,
  type Slice,
  sliceEncode,
  slicePieces,
  sliceRender,
  sliceScalesOf,
  slicesOf,
} from '@photo/doc';
import { type Piece, trimBox } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  renderDocument,
  renderStepsFiles,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { createZip } from '../../../shared/lib/zip';
import { saver } from '../../../shared/platform';

/*
 * Photoshop's slices and Illustrator's Asset Export: each slice of the
 * photo saved as a file of its own, once for every size it is set to
 * (1x, 2x … each with its suffix and format). A box is cut from the
 * finished picture; a layer's slice is the box around what that layer
 * draws, cut from the finished picture or (an asset) the layer alone on
 * clear. The picture is drawn again at each size, so lines stay sharp.
 */

/** One file of a slice export. */
export type SliceFile = { name: string; width: number; height: number };

let runs = 0;

/** A clear picture the photo's size: what a layer alone is drawn on. */
async function clearPicture(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  // A canvas saves only once it has a context.
  canvas.getContext('2d');
  return canvas.convertToBlob({ type: 'image/png' });
}

/** The box around what is drawn on a picture; null when nothing is. */
async function drawnOn(file: Blob): Promise<Piece | null> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = bitmap;
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No 2D canvas to find the drawing on.');
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    const sides = { top: true, bottom: true, left: true, right: true };
    // Nothing to trim: what is drawn fills the picture.
    return (
      trimBox(data, width, height, 'clear', sides) ??
      (data.some((value, i) => i % 4 === 3 && value > 0)
        ? { x: 0, y: 0, width, height }
        : null)
    );
  } finally {
    bitmap.close();
  }
}

/** "Logo@2x.png", then "Logo@2x-2.png" when two would share a name. */
function unique(used: Set<string>, base: string, extension: string) {
  const clean = base.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'slice';
  let name = `${clean}.${extension}`;
  for (let n = 2; used.has(name.toLowerCase()); n++) {
    name = `${clean}-${n}.${extension}`;
  }
  used.add(name.toLowerCase());
  return name;
}

/**
 * The photo's slices (those named or with the ids given, else all) as
 * files: one on its own, several in one ZIP. A layer's slice whose layer
 * draws nothing is left out. Throws when the photo isn't open or has no
 * slices.
 */
export async function sliceFiles(
  photoId: string,
  which?: readonly string[],
): Promise<{ blob: Blob; name: string; files: SliceFile[] }> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const slices = slicesOf(photo).filter(
    (slice) =>
      !which || which.some((id) => id === slice.id || id === slice.name),
  );
  if (!slices.length) throw new Error('This photo has no slices.');
  runs += 1;
  const run = runs;
  const clear = slices.some((slice) => slice.of)
    ? await clearPicture(photo.source.width, photo.source.height)
    : null;
  const used = new Set<string>();
  const entries: { name: string; blob: Blob; file: SliceFile }[] = [];
  for (const [k, { scale, suffix, format }] of sliceScalesOf(photo).entries()) {
    let finished: Promise<Blob> | null = null;
    const whole = () => {
      finished ??= renderDocument(
        `slices:${run}:${k}`,
        photo.source.blob,
        sliceRender(photo, { scale }),
      );
      return finished;
    };
    for (const slice of slices) {
      const cut = await cutOf(slice, scale, whole, (of) =>
        renderDocument(
          `slices:${run}:${k}:${slice.id}`,
          clear as Blob,
          sliceRender(photo, { scale, alone: of }),
        ),
      );
      if (!cut) continue;
      const [made] = await renderStepsFiles(
        `slices:${run}:${k}:${slice.id}:file`,
        cut.from,
        [
          {
            toolId: ARTBOARDS_TOOL,
            values: { boards: [{ ...cut.box, name: slice.name }] },
          },
          sliceEncode(format),
        ],
      );
      if (!made) continue;
      const name = unique(
        used,
        `${slice.name}${suffix}`,
        extensionFor(made.blob.type),
      );
      entries.push({
        name,
        blob: made.blob,
        file: {
          name,
          width: made.width || cut.box.width,
          height: made.height || cut.box.height,
        },
      });
    }
  }
  if (!entries.length) throw new Error('The slices’ layers draw nothing.');
  const files = entries.map((entry) => entry.file);
  if (entries.length === 1) {
    return { blob: entries[0].blob, name: entries[0].name, files };
  }
  return {
    blob: await createZip(entries.map(({ name, blob }) => ({ name, blob }))),
    name: `${stripExtension(photo.name)}-slices.zip`,
    files,
  };
}

/** Where a slice is cut from, and its box there; null when its layer draws nothing. */
async function cutOf(
  slice: Slice,
  scale: number,
  whole: () => Promise<Blob>,
  aloneOf: (of: string) => Promise<Blob>,
): Promise<{ from: Blob; box: Piece } | null> {
  if (!slice.of) {
    const [box] = slicePieces([slice], scale);
    return box ? { from: await whole(), box } : null;
  }
  const alone = await aloneOf(slice.of);
  const box = await drawnOn(alone);
  if (!box) return null;
  return { from: slice.alone ? alone : await whole(), box };
}

/** Saves the photo's slices, saying how it went; the files, or null when it failed. */
export async function downloadSlices(
  photoId: string,
  which?: readonly string[],
) {
  const progress = toast.add({
    type: 'loading',
    title: translate('Saving the slices…'),
    timeout: 0,
  });
  try {
    const made = await holdingLeave('export', () => sliceFiles(photoId, which));
    saver().save(made.blob, made.name);
    toast.update(progress, {
      type: 'success',
      title:
        made.files.length === 1
          ? translate('1 file exported')
          : translate('{count} files exported', { count: made.files.length }),
      timeout: 4000,
    });
    return made;
  } catch {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t save the slices'),
      timeout: 6000,
    });
    return null;
  }
}
