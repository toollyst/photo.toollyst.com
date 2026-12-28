import {
  ARTBOARDS_TOOL,
  fitFileName,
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
  type NotDrawn,
  notDrawnSaid,
  renderDocument,
  renderStepsFiles,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { extensionFor, stripExtension } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import type { Smaller } from '../../../shared/lib/smaller';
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

/**
 * The box around what is drawn on a picture, and the picture's size; the
 * box null when nothing is.
 */
async function drawnOn(
  file: Blob,
): Promise<{ box: Piece | null; width: number; height: number }> {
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
    const box =
      trimBox(data, width, height, 'clear', sides) ??
      (data.some((value, i) => i % 4 === 3 && value > 0)
        ? { x: 0, y: 0, width, height }
        : null);
    return { box, width, height };
  } finally {
    bitmap.close();
  }
}

/** "Logo@2x.png", then "Logo@2x-2.png" when two would share a name. */
function unique(used: Set<string>, base: string, extension: string) {
  const clean = base.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'slice';
  // Cut to fit by bytes, the number and extension kept (RT-163).
  let name = fitFileName(clean, `.${extension}`);
  for (let n = 2; used.has(name.toLowerCase()); n++) {
    name = fitFileName(clean, `-${n}.${extension}`);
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
): Promise<{
  blob: Blob;
  name: string;
  files: SliceFile[];
  /** Says which layers couldn't be drawn and aren't in the files. */
  smaller?: Smaller;
}> {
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
  const scales = sliceScalesOf(photo);
  const notIn: NotDrawn[] = [];
  const missing = (layers: NotDrawn[]) => notIn.push(...layers);
  const alone = (key: string, scale: number, of: string) =>
    renderDocument(
      `slices:${run}:${key}`,
      clear as Blob,
      sliceRender(photo, { scale, alone: of }),
      { missing },
    );
  // A layer's box is found once, at the largest size, so every size is
  // that box scaled: an icon at 0.5x is exactly half its 1x width even
  // where its edge falls between pixels there.
  const largest = Math.max(...scales.map((each) => each.scale));
  const boxes = new Map<string, Piece | null>();
  for (const slice of slices) {
    if (!slice.of || boxes.has(slice.of)) continue;
    const { box } = await drawnOn(
      await alone(`measure:${slice.id}`, largest, slice.of),
    );
    boxes.set(
      slice.of,
      box && {
        x: box.x / largest,
        y: box.y / largest,
        width: box.width / largest,
        height: box.height / largest,
      },
    );
  }
  for (const [k, { scale, suffix, format }] of scales.entries()) {
    let finished: Promise<Blob> | null = null;
    const whole = () => {
      finished ??= renderDocument(
        `slices:${run}:${k}`,
        photo.source.blob,
        sliceRender(photo, { scale }),
        { photoId: photo.id, missing },
      );
      return finished;
    };
    for (const slice of slices) {
      const cut = await cutOf(
        slice,
        scale,
        whole,
        (of) => alone(`${k}:${slice.id}`, scale, of),
        boxes,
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
  const smaller = notDrawnSaid(notIn);
  if (!entries.length) {
    throw new Error(smaller?.note ?? 'The slices’ layers draw nothing.');
  }
  const said = smaller ? { smaller } : {};
  const files = entries.map((entry) => entry.file);
  if (entries.length === 1) {
    return { blob: entries[0].blob, name: entries[0].name, files, ...said };
  }
  return {
    blob: await createZip(entries.map(({ name, blob }) => ({ name, blob }))),
    name: fitFileName(stripExtension(photo.name), '-slices.zip'),
    files,
    ...said,
  };
}

/**
 * Where a slice is cut from, and its box there; null when its layer draws
 * nothing. A layer's box is `boxes`' (at 1x) at this scale, rounded.
 */
async function cutOf(
  slice: Slice,
  scale: number,
  whole: () => Promise<Blob>,
  aloneOf: (of: string) => Promise<Blob>,
  boxes: ReadonlyMap<string, Piece | null>,
): Promise<{ from: Blob; box: Piece } | null> {
  if (!slice.of) {
    const [box] = slicePieces([slice], scale);
    return box ? { from: await whole(), box } : null;
  }
  const base = boxes.get(slice.of);
  if (!base) return null;
  const alone = await aloneOf(slice.of);
  const { width, height } = await drawnOn(alone);
  const x = Math.min(Math.max(0, Math.round(base.x * scale)), width - 1);
  const y = Math.min(Math.max(0, Math.round(base.y * scale)), height - 1);
  const box = {
    x,
    y,
    width: Math.max(1, Math.min(Math.round(base.width * scale), width - x)),
    height: Math.max(1, Math.min(Math.round(base.height * scale), height - y)),
  };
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
    if (!(await saver().save(made.blob, made.name))) {
      toast.close(progress);
      return made;
    }
    toast.update(progress, {
      type: made.smaller ? 'info' : 'success',
      title:
        made.files.length === 1
          ? translate('1 file exported')
          : translate('{count} files exported', { count: made.files.length }),
      ...(made.smaller ? { description: made.smaller.said } : {}),
      timeout: made.smaller ? 8000 : 4000,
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
