import { brushTipRender } from '@photo/doc';
import {
  changeOwnBrush,
  keepOwnBrush,
  layerFrame,
  msg,
  ownBrush,
  pictureAsTip,
  pictureWithSoon,
  removeOwnBrush,
  translate,
  usePhotoStore,
} from '@photo/editor';
import { type Brush, stableStringify, tipFromPixels } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { say } from '../../../shared/lib/say';
import { pxBrush } from '../../../shared/model/tools/px-brush';
import {
  BRUSH,
  type BrushKey,
  keyOf,
  takeWhole,
  useBrushInHand,
} from './brush';

/*
 * The brush in hand kept among the person's own, and one made of what is
 * on the photo.
 */

/** Which of the person's own is in hand; null for another's. */
export const ownIdOf = (key: BrushKey) =>
  key.startsWith('own:') ? key.slice('own:'.length) : null;

/** Whether it was changed since it was picked. */
export const isChanged = (brush: Brush, picked: Brush) =>
  brush !== picked && stableStringify(brush) !== stableStringify(picked);

/** As it is in hand, with how wide that is. */
function inHand(photoId: string) {
  const { brush, files } = useBrushInHand.getState();
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return { brush, files };
  const { width, height } = layerFrame(photo);
  const madeSize = pxBrush(BRUSH, Math.min(width, height));
  return { brush: { ...brush, madeSize }, files };
}

const couldnt = (error: unknown) => {
  console.warn(error);
  say(
    msg('The brush couldn’t be kept'),
    error instanceof Error ? error.message : '',
  );
};

/** Keeps the brush in hand as one of the person's own, and has it in hand. */
export async function keepInHand(photoId: string, name: string) {
  const { brush, files } = inHand(photoId);
  try {
    const id = await keepOwnBrush(name, brush, files);
    const kept = id && (await ownBrush(id));
    if (!kept) return;
    useBrushInHand.setState({
      key: keyOf('own', kept.id),
      brush: kept.brush,
      picked: kept.brush,
      files: kept.files,
    });
    toast.add({
      type: 'success',
      title: translate('{name} is among your brushes', { name: kept.name }),
    });
  } catch (error) {
    couldnt(error);
  }
}

/** The person's own in hand is as it was changed from now on. */
export async function updateInHand(photoId: string) {
  const own = ownIdOf(useBrushInHand.getState().key);
  try {
    const before = own && (await ownBrush(own));
    if (!before) return;
    const { brush, files } = inHand(photoId);
    await changeOwnBrush({ ...before, brush, files });
    useBrushInHand.setState({ brush, picked: brush });
  } catch (error) {
    couldnt(error);
  }
}

export async function renameOwn(id: string, name: string) {
  try {
    const before = await ownBrush(id);
    const next = before && (await changeOwnBrush(before, name));
    if (next && useBrushInHand.getState().key === keyOf('own', id)) {
      useBrushInHand.setState({ key: keyOf('own', next) });
    }
  } catch (error) {
    couldnt(error);
  }
}

/** Takes one of the person's own away: it can be had back. */
export async function removeOwn(id: string) {
  try {
    const before = await ownBrush(id);
    await removeOwnBrush(id);
    if (!before) return;
    toast.add({
      title: translate('{name} is gone from your brushes', {
        name: before.name,
      }),
      actionProps: {
        children: translate('Undo'),
        onClick: () =>
          void keepOwnBrush(before.name, before.brush, before.files).then(
            (again) => {
              if (again && useBrushInHand.getState().key === keyOf('own', id)) {
                useBrushInHand.setState({ key: keyOf('own', again) });
              }
            },
            couldnt,
          ),
      },
    });
  } catch (error) {
    couldnt(error);
  }
}

/** The largest tip there is, in Photoshop's too. */
const LONGEST = 5000;
/** How far apart its marks are, as Photoshop has a brush made of a picture. */
const SPACING = 25;

/** A picture's bytes; it is let go of. */
function bytesOf(picture: ImageBitmap) {
  const { width, height } = picture;
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('Canvas is not available.');
  context.drawImage(picture, 0, 0);
  picture.close();
  return context.getImageData(0, 0, width, height);
}

/**
 * Photoshop's Define Brush Preset: a brush whose tip is layer `from`
 * alone, or what is selected of what shows, at the photo's own pixels; the
 * darker, the more paint. It is kept, and in hand.
 */
export async function brushOfPhoto(
  photoId: string,
  name: string,
  from?: string,
) {
  const photo = usePhotoStore.getState().photos[photoId];
  const render = photo && brushTipRender(photo, from);
  if (!render) return;
  const { width, height } = layerFrame(photo);
  const long = Math.max(width, height);
  const drawn = Math.min(LONGEST, long);
  const busy = toast.add({
    type: 'loading',
    title: translate('Making a brush…'),
    timeout: 0,
  });
  try {
    const picture = await pictureWithSoon(photoId, () => render, undefined, {
      full: true,
      side: drawn,
    });
    const tip = picture && tipFromPixels(bytesOf(picture), LONGEST);
    if (!picture) return;
    if (!tip) {
      say(
        msg('No brush was made'),
        msg('It is all white or see-through: dark places become the paint.'),
      );
      return;
    }
    const { tip: asset, files } = await pictureAsTip(tip);
    const madeSize = Math.min(
      LONGEST,
      Math.round((Math.max(tip.width, tip.height) * long) / drawn),
    );
    const id = await keepOwnBrush(
      name,
      { tip: asset, spacing: SPACING, madeSize },
      files,
    );
    const kept = id && (await ownBrush(id));
    if (!kept) return;
    await takeWhole(photoId, kept);
    toast.add({
      type: 'success',
      title: translate('{name} is among your brushes', { name: kept.name }),
    });
  } catch (error) {
    couldnt(error);
  } finally {
    toast.close(busy);
  }
}
