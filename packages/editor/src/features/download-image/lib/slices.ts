import {
  assetRender,
  fitFileName,
  type LayerBox,
  layerPart,
  type PhotoDocument,
  type SliceFile,
  type Step,
  sliceFilesOf,
  sliceLayer,
  sliceRender,
  sliceStepsOf,
  slicesOf,
} from '@photo/doc';
import type { Size } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  drawnBoxOf,
  layerFrame,
  type NotDrawn,
  notDrawnSaid,
  type Photo,
  renderPieces,
  renderSvgPieces,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { stripExtension } from '../../../shared/lib/format';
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
 * clear. The picture is drawn again at each size, so lines stay sharp, and
 * cut and saved where it is drawn, so only the files leave the worker.
 */

/** One file made of a slice. */
export type MadeSlice = { file: SliceFile; blob: Blob };

let runs = 0;

/** A clear picture the photo's size: what a layer alone is drawn on. */
async function clearPicture({ width, height }: Size) {
  const canvas = new OffscreenCanvas(width, height);
  // A canvas saves only once it has a context.
  canvas.getContext('2d');
  return canvas.convertToBlob({ type: 'image/png' });
}
/** What a layer was found to draw, and by which steps: the same ones draw the same. */
type Found = { steps: Step[]; box: LayerBox };
const found = new WeakMap<PhotoDocument['steps'][number], Found>();
const sameSteps = (a: readonly Step[], b: readonly Step[]) =>
  a.length === b.length && a.every((step, i) => step === b[i]);

/** Its file isn't wanted, only where it is. */
const NO_FILE = [{ x: 0, y: 0, width: 1, height: 1 }];

/** How large all of the canvas is drawn, at most, to find about where a layer is. */
const ABOUT = 1024;

/**
 * Where layer `id` draws something, in pixels of the canvas: about where on
 * a small copy of all of it, then to the pixel on that part alone. What is
 * too faint to be on the small one makes the part larger.
 */
async function findDrawn(
  frame: Size,
  photo: PhotoDocument,
  id: string,
  missing: (layers: NotDrawn[]) => void,
): Promise<LayerBox> {
  const look = async (part: NonNullable<LayerBox>, scale = 1) => {
    runs += 1;
    const { size, document } = layerPart(photo, id, frame, part, {
      scale,
      boxes: NO_FILE,
    });
    const source = await clearPicture(size);
    return drawnBoxOf(`slices:${runs}`, source, document, { missing });
  };
  const all = { x: 0, y: 0, ...frame };
  const scale = ABOUT / Math.max(frame.width, frame.height);
  if (scale > 0.5) return look(all);
  const about = await look(
    {
      x: 0,
      y: 0,
      width: Math.max(1, Math.round(frame.width * scale)),
      height: Math.max(1, Math.round(frame.height * scale)),
    },
    scale,
  );
  for (let room = 4 / scale; about; room *= 4) {
    const along = (from: number, side: number, whole: number) => {
      const start = Math.max(0, Math.floor(from / scale - room));
      const end = Math.min(whole, Math.ceil((from + side) / scale + room));
      return [start, end - start] as const;
    };
    const [x, width] = along(about.x, about.width, frame.width);
    const [y, height] = along(about.y, about.height, frame.height);
    const box = await look({ x, y, width, height });
    if (!box) break;
    // Drawn right up to an edge of the part that isn't the canvas's: more of it is past it.
    const isWhole =
      (box.x > 0 || !x) &&
      (box.y > 0 || !y) &&
      (box.x + box.width < width || x + width === frame.width) &&
      (box.y + box.height < height || y + height === frame.height);
    if (isWhole) return { ...box, x: box.x + x, y: box.y + y };
  }
  return look(all);
}

/** The box round what a layer draws alone, at 1x; null for nothing. */
async function layerBoxOf(
  photo: Photo,
  id: string,
  missing: (layers: NotDrawn[]) => void,
): Promise<LayerBox> {
  const steps = sliceStepsOf(photo, id);
  const key = steps.findLast((step) => step.id === id || step.groupId);
  if (!key) return null;
  const before = found.get(key);
  if (before && sameSteps(before.steps, steps)) return before.box;
  const frame = layerFrame(photo);
  const box = await findDrawn(frame, sliceLayer(photo, id, frame), id, missing);
  found.set(key, { steps, box });
  return box;
}

/** What each layer a slice is of draws alone, at 1x (these slices, else all). */
export async function sliceBoxes(
  photo: Photo,
  which?: readonly string[],
  missing: (layers: NotDrawn[]) => void = () => {},
): Promise<Map<string, LayerBox>> {
  const drawn = new Map<string, LayerBox>();
  for (const { id, name, of } of slicesOf(photo)) {
    if (!of || drawn.has(of)) continue;
    if (which && !which.includes(id) && !which.includes(name)) continue;
    drawn.set(of, await layerBoxOf(photo, of, missing));
  }
  return drawn;
}

/**
 * The files the photo's slices (those named or with the ids given, else
 * all) will be, before any is made: their names and sizes.
 */
export const slicesTold = async (
  photo: Photo,
  which?: readonly string[],
  missing?: (layers: NotDrawn[]) => void,
): Promise<SliceFile[]> =>
  sliceFilesOf(photo, await sliceBoxes(photo, which, missing), which);

const pictures = new WeakMap<
  Step,
  { steps: Step[]; key: string; blob: Blob }
>();

/**
 * An asset as its file will show it, `side` px on its longer side at most:
 * drawn again only when its layer is another. Null when it draws nothing,
 * or isn't one.
 */
export async function assetPicture(
  photo: Photo,
  id: string,
  side: number,
): Promise<Blob | null> {
  const slice = slicesOf(photo).find((each) => each.id === id);
  const of = slice?.alone ? slice.of : undefined;
  if (!slice || !of) return null;
  const steps = sliceStepsOf(photo, of);
  const { room } = slice;
  const key = `${side} ${room?.width}x${room?.height}`;
  const last = steps.at(-1);
  const before = last && pictures.get(last);
  if (before?.key === key && sameSteps(before.steps, steps)) return before.blob;
  const drawn = await sliceBoxes(photo, [id]);
  const size = room ?? drawn.get(of);
  if (!size) return null;
  const scale = Math.min(1, side / Math.max(size.width, size.height));
  const [file] = sliceFilesOf(
    {
      ...photo,
      layout: {
        slices: [{ ...slice, scales: [{ scale, suffix: '', format: 'png' }] }],
      },
    },
    drawn,
  );
  if (!file) return null;
  for await (const { blob } of makeSlices(photo, [file], () => {})) {
    if (last) pictures.set(last, { steps, key, blob });
    return blob;
  }
  return null;
}

/** Those drawn as one picture: an asset alone, or all that are cut from the finished one at a size. */
function byPicture(files: readonly SliceFile[]): SliceFile[][] {
  const pictures = new Map<string, SliceFile[]>();
  for (const file of files) {
    const { slice, scale, format } = file;
    const key = `${slice.alone ? slice.id : ''}|${scale}|${format}`;
    const same = pictures.get(key);
    if (same) same.push(file);
    else pictures.set(key, [file]);
  }
  return [...pictures.values()];
}

/** Makes the files told, a picture at a time, each handed on as it is there. */
export async function* makeSlices(
  photo: Photo,
  files: readonly SliceFile[],
  missing: (layers: NotDrawn[]) => void,
): AsyncGenerator<MadeSlice> {
  for (const part of byPicture(files)) {
    const [first] = part;
    const { slice, scale, format } = first;
    runs += 1;
    const key = `slices:${runs}`;
    const asset = slice.alone
      ? assetRender(photo, first, layerFrame(photo))
      : null;
    const document =
      asset?.document ??
      sliceRender(photo, { scale, format, boxes: part.map(({ box }) => box) });
    const source = asset ? await clearPicture(asset.size) : photo.source.blob;
    const options = { missing, ...(asset ? {} : { photoId: photo.id }) };
    const blobs =
      format === 'svg'
        ? await renderSvgPieces(key, source, document, options)
        : (await renderPieces(key, source, document, options)).map(
            ({ blob }) => blob,
          );
    for (const [i, file] of part.entries()) {
      if (blobs[i]) yield { file, blob: blobs[i] };
    }
  }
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
  files: { name: string; width: number; height: number }[];
  /** Says which layers couldn't be drawn and aren't in the files. */
  smaller?: Smaller;
}> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const notIn: NotDrawn[] = [];
  const missing = (layers: NotDrawn[]) => void notIn.push(...layers);
  const told = await slicesTold(photo, which, missing);
  const made: MadeSlice[] = [];
  for await (const each of makeSlices(photo, told, missing)) made.push(each);
  // As they were told, whichever was drawn first.
  made.sort((a, b) => told.indexOf(a.file) - told.indexOf(b.file));
  const smaller = notDrawnSaid(notIn);
  if (!made.length) {
    throw new Error(
      smaller?.note ??
        (slicesOf(photo).length
          ? 'The slices’ layers draw nothing.'
          : 'This photo has no slices.'),
    );
  }
  const said = smaller ? { smaller } : {};
  const files = made.map(({ file: { name, width, height } }) => ({
    name,
    width,
    height,
  }));
  if (made.length === 1) {
    return { blob: made[0].blob, name: files[0].name, files, ...said };
  }
  return {
    blob: await createZip(
      made.map(({ file, blob }) => ({ name: file.name, blob })),
    ),
    name: slicesZip(photo),
    files,
    ...said,
  };
}

/** What the ZIP of a photo's slices is called. */
export const slicesZip = ({ name }: Pick<Photo, 'name'>) =>
  fitFileName(stripExtension(name), '-slices.zip');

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
