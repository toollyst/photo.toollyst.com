import {
  bakeFlow,
  cssOf,
  type Element,
  elementAssets,
  elementOf,
  type Flow,
  isFlowProblem,
  layerName,
  listedAs,
  maskedLayerFlow,
  type PhotoDocument,
  pasteElement,
  pasteInAreaFlow,
  pasteOnPages,
  settle,
  stepOf,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import {
  commitFlow,
  elementFrom,
  elementPicture,
  elementSvg,
  holdAssets,
  layerFrame,
  letAssetsGo,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { making, selectionKept } from '../../../features/area-selection';
import { selectOne, usePicked } from '../../../features/edit-steps';
import { msg, translate } from '../../../shared/i18n';
import { clipboard } from '../../../shared/platform';

/*
 * Layers copied and pasted (⌘C, ⌘X, ⌘V). What is copied is kept here
 * whole, to be put on this photo or another as the layers they are; the
 * system's clipboard has a picture of it, for other apps.
 */

/** What is copied: of one photo as it was then. */
type Held = {
  photoId: string;
  /** The layers it was made of: still there, or cut. */
  of: readonly string[];
  /** One layer, or several to be as many again. */
  whole: boolean;
  /** For the photo it is of: with what it follows and reads there. */
  own: Element;
  /** For another: on its own, or why it can't be. */
  apart: Promise<Element | Error>;
  /** The picture other apps are given, and what pastes back as it. */
  picture: { width: number; height: number; pixels: Uint8ClampedArray } | null;
  release: () => void;
};

let held: Held | null = null;
/** A copy still being made: what is pasted meanwhile is that, not the one before it. */
let coming: Promise<unknown> | null = null;
/** The window was left, or something else copied in it, since: what is on the system's clipboard may be newer. */
let mayBeOlder = false;
/** A copy begins: what comes after it is newer. */
const begins = () => {
  mayBeOlder = false;
};

/** Whether layers are copied, by how many and what they are called: for the buttons that paste. */
export const useHeldLayers = create<{ name: string; count: number } | null>(
  () => null,
);

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

const say = (title: string, description?: string) =>
  toast.add({ type: 'info', title: translate(title), description });

/** A picture small enough to tell two apart by. */
const SMALL = 48;
async function known(png: Blob): Promise<Held['picture']> {
  // Its size from its head, so that nothing of a large one is drawn here.
  const head = new DataView(await png.slice(0, 24).arrayBuffer());
  if (head.byteLength < 24 || head.getUint32(0) !== 0x89504e47) return null;
  const image = await createImageBitmap(png, {
    resizeWidth: SMALL,
    resizeHeight: SMALL,
  });
  const canvas = new OffscreenCanvas(SMALL, SMALL);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context?.drawImage(image, 0, 0);
  image.close();
  const pixels = context?.getImageData(0, 0, SMALL, SMALL).data;
  if (!pixels) return null;
  return { width: head.getUint32(16), height: head.getUint32(20), pixels };
}

/** Whether a picture is the one given to other apps: they hand it back made anew, a step off here and there. */
async function isOurs(png: Blob, { picture }: Held): Promise<boolean> {
  if (!picture) return false;
  const other = await known(png).catch(() => null);
  return (
    !!other &&
    other.width === picture.width &&
    other.height === picture.height &&
    other.pixels.every((value, at) => Math.abs(value - picture.pixels[at]) < 6)
  );
}

/** The longest side of the picture other apps are given, px. */
const MOST = 16_384;

function hold(photo: Photo, document: PhotoDocument, ids: string[]): boolean {
  const [one] = ids;
  const listed = listedAs(document, one);
  const whole = ids.length === 1 && !!document.groups[listed]?.board;
  const step = document.steps.find(({ id }) => id === one);
  const name =
    ids.length > 1
      ? translate('Layers')
      : (document.groups[listed]?.name ??
        (step ? layerName(document, step) : translate('Layer')));
  const frame = layerFrame(photo);
  const own = elementOf(document, ids, name, frame, { asIs: true });
  if ('problem' in own) {
    say(msg('There is nothing on it to copy.'));
    return false;
  }
  held?.release();
  const assets = elementAssets(own);
  const letGo = holdAssets(assets);
  const now: Held = {
    photoId: photo.id,
    of: document === photo ? ids : [],
    whole,
    own,
    apart: elementFrom({ ...photo, ...document }, ids, name).catch(
      (error: unknown) =>
        error instanceof Error ? error : new Error(String(error)),
    ),
    picture: null,
    release: () => {
      letGo();
      letAssetsGo(assets);
    },
  };
  held = now;
  useHeldLayers.setState({ name, count: ids.length }, true);
  void givePicture(now);
  return true;
}

/** The picture of it on the system's clipboard; without it, it is pasted here all the same. */
async function givePicture(now: Held) {
  try {
    const element = await now.apart;
    const png = await elementPicture(
      element instanceof Error ? now.own : element,
      MOST,
    );
    now.picture = await known(png);
    // Something copied since, here or in another app, is newer: it stays.
    if (held !== now || mayBeOlder) return;
    await clipboard().writeImage(png);
  } catch (error) {
    console.warn('The picture of what was copied', error);
  }
}

/** Copies layers `ids` of a photo; whether there was anything to. */
export function copyLayers(photoId: string, ids: readonly string[]): boolean {
  const photo = photoOf(photoId);
  if (!photo || !ids.length) return false;
  begins();
  const listed = [...new Set(ids.map((id) => listedAs(photo, id)))];
  if (!hold(photo, photo, listed)) return false;
  toast.add({
    type: 'success',
    title:
      listed.length === 1
        ? translate('Copied the layer')
        : translate('Copied {count} layers', { count: listed.length }),
    timeout: 2500,
  });
  return true;
}

/** Copies what is selected of the photo, as the layer ⌘J would make of it. */
export function copyArea(photoId: string): Promise<boolean> {
  begins();
  const made = areaCopied(photoId);
  coming = made;
  void made.finally(() => {
    if (coming === made) coming = null;
  });
  return made;
}

/** The layer a flow makes of a photo copied, the photo as it was. */
function heldFrom(
  photo: Photo,
  flow: Flow<unknown>,
  title: string,
): Awaited<ReturnType<Parameters<typeof making>[1]>> {
  if (isFlowProblem(flow)) {
    return { outcome: { done: false, problem: flow } };
  }
  const edit = flow.make(photo, []);
  const { selection } = edit ?? {};
  const id =
    selection?.kind === 'step'
      ? selection.stepId
      : selection?.kind === 'group'
        ? selection.groupId
        : null;
  if (!edit || !id) {
    return { outcome: { done: false, problem: { problem: 'empty' } } };
  }
  const document = settle(photo, edit);
  if (!hold(photo, document, [listedAs(document, id)])) return null;
  return { outcome: { done: true, result: id }, made: { title } };
}

const areaCopied = (photoId: string): Promise<boolean> =>
  making(msg('Copying what is selected…'), async () => {
    await selectionKept(photoId);
    const photo = photoOf(photoId);
    if (!photo?.area) return null;
    const flow = await maskedLayerFlow(photo, photoPorts(photoId));
    return heldFrom(photo, flow, translate('Copied what is selected'));
  });

/** Copies all that shows, selected or not, as one picture (Photoshop's Copy Merged); only what is selected, with a selection. */
export async function copyShown(photoId: string): Promise<boolean> {
  const { photos } = usePhotoStore.getState();
  if (photos[photoId]?.area) return copyArea(photoId);
  begins();
  const made = making(msg('Copying what shows…'), async () => {
    const photo = photoOf(photoId);
    if (!photo) return null;
    const flow = await bakeFlow(photo, { kind: 'stamp' }, photoPorts(photoId));
    return heldFrom(photo, flow, translate('Copied all that shows'));
  });
  coming = made;
  return made.finally(() => {
    if (coming === made) coming = null;
  });
}

/** In the selection, or all round it: on a layer it masks. */
async function pasteInArea(
  photoId: string,
  element: Element,
  whole: boolean,
  outside: boolean,
): Promise<string[] | null> {
  let made: string[] = [];
  await making(msg('Pasting in what is selected…'), async () => {
    await selectionKept(photoId);
    const photo = photoOf(photoId);
    if (!photo?.area) return null;
    const outcome = commitFlow(
      photoId,
      await pasteInAreaFlow(photo, element, photoPorts(photoId), {
        whole,
        outside,
        name: outside
          ? translate('Round the selection')
          : translate('In the selection'),
      }),
    );
    if (outcome.done) made = outcome.result;
    return { outcome };
  });
  return made;
}

/** Where what is copied is pasted: where it was over what is selected, or under it, in or round the selection, or on every page. */
export type PastePlace = 'over' | 'under' | 'inside' | 'outside' | 'pages';

/** Pastes what is copied on a photo, selected; its layers, or null when nothing is copied or it can't go there. */
export async function pasteLayers(
  photoId: string,
  place: PastePlace = 'over',
): Promise<string[] | null> {
  await coming;
  const now = held;
  if (!now) return null;
  const element = now.photoId === photoId ? now.own : await now.apart;
  if (element instanceof Error) {
    say(msg('It can be pasted on its own photo only'), element.message);
    return null;
  }
  const made =
    place === 'inside' || place === 'outside'
      ? await pasteInArea(photoId, element, now.whole, place === 'outside')
      : usePhotoStore.getState().edit(photoId, (photo) =>
          place === 'pages'
            ? pasteOnPages(photo, element, layerFrame(photo), {
                whole: now.whole,
                still:
                  now.photoId === photoId &&
                  now.of.some(
                    (id) => !!photo.groups[id] || !!stepOf(photo, id),
                  ),
              })
            : pasteElement(photo, element, layerFrame(photo), {
                whole: now.whole,
                under: place === 'under',
              }),
        );
  if (!made?.length) return null;
  const photo = photoOf(photoId);
  if (photo) selectOne(photoId, photo.selection);
  if (made.length > 1) usePicked.getState().pick(photoId, made);
  return made;
}

/** Layers of a photo as code on the system's clipboard: CSS of its shapes and texts, or a drawing as SVG. */
export async function copyAsCode(
  photoId: string,
  ids: readonly string[],
  as: 'css' | 'svg',
): Promise<boolean> {
  const photo = photoOf(photoId);
  if (!photo || !ids.length) return false;
  try {
    const code =
      as === 'css'
        ? cssOf(photo, ids, layerFrame(photo))
        : await elementSvg(
            await elementFrom(
              photo,
              [...new Set(ids.map((id) => listedAs(photo, id)))],
              translate('Layers'),
            ),
          );
    if (!code) {
      say(
        msg('CSS can’t draw it'),
        translate('Shapes, paths and texts can be copied as CSS.'),
      );
      return false;
    }
    await clipboard().writeText(code);
  } catch (error) {
    toast.add({
      type: 'error',
      title: translate('Couldn’t copy it'),
      description: error instanceof Error ? error.message : undefined,
    });
    return false;
  }
  toast.add({
    type: 'success',
    title: translate(
      as === 'css' ? msg('Copied as CSS') : msg('Copied as SVG'),
    ),
    timeout: 2500,
  });
  return true;
}

/**
 * Whether ⌘V means the layers copied here, given what the system's
 * clipboard has: always until the window is left or something else is
 * copied in it, and then while that is still the picture of them.
 */
export async function pastesHeld(
  files: readonly File[],
  text: string,
): Promise<boolean> {
  await coming;
  if (!held) return false;
  if (!mayBeOlder) return true;
  const [file] = files;
  if (file) return isOurs(file, held);
  return !text;
}

/** Whether there are layers to paste, or will be. */
export const holdsLayers = () => !!held || !!coming;

/** Hears what may put something newer on the system's clipboard. Returns the stop. */
export function startCopies(): () => void {
  const older = () => {
    mayBeOlder = true;
  };
  window.addEventListener('blur', older);
  // Letters copied in a field: ours is said by `preventDefault`.
  const copied = (event: ClipboardEvent) => {
    if (!event.defaultPrevented) older();
  };
  window.addEventListener('copy', copied);
  window.addEventListener('cut', copied);
  return () => {
    window.removeEventListener('blur', older);
    window.removeEventListener('copy', copied);
    window.removeEventListener('cut', copied);
  };
}
