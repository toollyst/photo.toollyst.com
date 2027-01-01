import { selectArea } from '@photo/doc';
import { colorView, type Photo, spotProof, usePhotoStore } from '@photo/editor';
import {
  type ColorShow,
  inkLimitOf,
  type OnPress,
  PLATES,
  type Plate,
  type PressProfile,
  pressRange,
  renderEngine,
} from '@photo/engine';
import { create } from 'zustand';

import { setOwn } from '../own-values';
import { spotProofOf } from './spot-print';

/*
 * The photo seen as it prints, for as long as that is on: a view, which
 * changes nothing of the photo. What it is printed on is the photo's own
 * (`layout.color`), set and undone as its values are.
 */

/** What of the print is seen: its colors, what changes, its plates, where there is too much ink. */
export type PrintShow = 'colors' | 'change' | 'plates' | 'over';

type Print = {
  /** The photo on the stage is seen so, whichever it is. */
  on: boolean;
  show: PrintShow;
  plates: readonly Plate[];
  /** Inks of the photo's own whose plates aren't seen, by name. */
  hidden: readonly string[];
  /** The most ink there may be, %; null: as the paper takes. */
  limit: number | null;
};

export const usePrint = create<Print>(() => ({
  on: false,
  show: 'colors',
  plates: PLATES,
  hidden: [],
  limit: null,
}));

export const startPrint = () => usePrint.setState({ on: true });

/** The photo as it is again. */
export const endPrint = () => usePrint.setState({ on: false });

export const togglePrint = () => usePrint.setState(({ on }) => ({ on: !on }));

/**
 * Gets the photo's print ready before it is asked for (a hand on its way to
 * the button): the first time a printer is worked out takes a moment.
 */
export async function readyPrint(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  const view = await colorView(
    photo.layout?.color,
    shownOf(photo, usePrint.getState()),
  );
  await renderEngine.inks(view, [[0, 0, 0]]);
}

/** Shows or hides one plate, the press's own or one of the photo's `inks`; the last one there is stays. */
export function togglePlate(plate: Plate | { ink: string }, inks: string[]) {
  const { plates, hidden } = usePrint.getState();
  const turned = <T>(all: readonly T[], on: (each: T) => boolean, one: T) =>
    all.filter((each) => (each === one ? !on(each) : on(each)));
  const next =
    typeof plate === 'string'
      ? {
          plates: turned(PLATES, (each) => plates.includes(each), plate),
          hidden,
        }
      : {
          plates,
          hidden: turned(inks, (each) => hidden.includes(each), plate.ink),
        };
  if (next.plates.length || inks.some((each) => !next.hidden.includes(each))) {
    usePrint.setState(next);
  }
}

export const hasInks = (press: PressProfile | undefined) =>
  !press || !('model' in press) || press.model === 'cmyk';

export const limitOf = (photo: Photo, limit: number | null) =>
  limit ?? inkLimitOf(photo.layout?.color);

/** What the stage shows of it: an RGB printer has no plates of its own. */
export function shownOf(
  photo: Photo,
  { show, plates, limit }: Pick<Print, 'show' | 'plates' | 'limit'>,
): ColorShow {
  const inks = hasInks(photo.layout?.color?.press);
  if (show === 'change') return 'change';
  if (!inks || show === 'colors') return 'colors';
  return show === 'plates'
    ? { plates: [...plates] }
    : { over: limitOf(photo, limit) };
}

/** The smallest dots a press holds, %: those of its lightest, and the room left in its darkest. */
export const DOTS = { light: 3, dark: 97 };

/**
 * Keeps the photo's whites and blacks where the press still prints dots
 * (Photoshop's highlight and shadow targets): its own Levels' output, set
 * and undone as by hand. Whether it could.
 */
export function keepInPress(
  photo: Photo,
  dots: { light: number; dark: number },
): boolean {
  const range = pressRange(photo.layout?.color, dots);
  if (!range) return false;
  setOwn(photo.id, 'layer:levels', {
    auto: false,
    outputBlack: range.black,
    outputWhite: range.white,
  });
  return true;
}

const lastOf = (photo: Photo) => photo.steps.at(-1)?.id ?? 'source';

/** How large a copy the numbers are read on: every pixel of a screen's. */
const READ_AT = 1600;

/** What the photo comes to on this paper; null when it can't be read now. */
export async function readPrint(photo: Photo, limit: number) {
  const view = await colorView(photo.layout?.color, 'colors');
  const proof = spotProofOf(photo);
  if (proof) {
    return renderEngine.readProof(proof.key, { view, limit }).catch(() => null);
  }
  return renderEngine
    .press(photo.id, lastOf(photo), { view, limit, maxSide: READ_AT })
    .catch(() => null);
}

/** The ink at a place (0–1) of the photo, the press's four then its own (`spotInksOf`); null where there is none. */
export async function inkOfPlace(photo: Photo, at: { x: number; y: number }) {
  const view = await colorView(photo.layout?.color, 'colors');
  const proof = spotProofOf(photo);
  if (proof) {
    const inks = await renderEngine
      .proofAt(proof.key, view, at)
      .catch(() => null);
    // Black laid over what is under it is on the black plate.
    return (
      inks && [
        ...inks.slice(0, 3),
        proof.spots.inks.reduce(
          (most, { black }, i) => (black ? Math.max(most, inks[4 + i]) : most),
          inks[3],
        ),
        ...inks.slice(4).filter((_, i) => !proof.spots.inks[i].black),
      ]
    );
  }
  return renderEngine
    .inkAt(photo.id, lastOf(photo), view, at)
    .catch(() => null);
}

/**
 * Selects what changes on paper, exactly what the view marks, so it can be
 * worked on by hand. Whether anything does.
 */
export async function selectChanged(photoId: string): Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return false;
  const view = await colorView(photo.layout?.color, 'colors');
  const asked = { view, limit: 0, mask: true };
  const proof = await spotProof(photo, { full: true });
  const { mask }: OnPress = await (proof
    ? renderEngine
        .readProof(proof.key, asked)
        .finally(() => renderEngine.leaveProof(proof.key))
    : renderEngine.press(photoId, lastOf(photo), asked));
  if (!mask) return false;
  const { frame, bounds } = mask;
  const asset = crypto.randomUUID();
  const box = bounds && {
    x: bounds.x / frame.width,
    y: bounds.y / frame.height,
    width: bounds.width / frame.width,
    height: bounds.height / frame.height,
  };
  return (
    usePhotoStore.getState().edit(photoId, (now) => {
      const edit = selectArea(now, {
        kind: 'pixels',
        asset,
        ...(box ? { bounds: box } : {}),
      });
      return edit && { ...edit, assets: { [asset]: mask.blob } };
    }) !== undefined
  );
}
