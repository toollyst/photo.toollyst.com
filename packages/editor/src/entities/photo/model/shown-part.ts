import type { PartPicture, PartReport } from '@photo/engine';
import { create } from 'zustand';

type PixelBox = Pick<PartPicture, 'x' | 'y' | 'width' | 'height'>;

/** A part of the photo's picture in its own pixels, as the stage shows it. */
export type ShownPart = Omit<PartReport, 'picture' | 'piece'> & {
  /** What the worker handed over, or the pieces it did, laid together here. */
  picture: ImageBitmap | OffscreenCanvas;
  /** What of it is there so far, in the picture's pixels; left out, all of it. */
  there?: readonly PixelBox[];
  /**
   * The piece that came last, in its place in it: laid in once another place
   * has one. A value dragged is drawn in the same place again and again, and
   * all that is round that isn't written anew for each.
   */
  latest?: PixelBox & { picture: ImageBitmap };
};

/**
 * What is on the stage at 100 % and over, in the photo's own pixels, while
 * its full-size picture is still being made (the engine's `PartReport`),
 * by photo. The stage lets go of it once it has drawn that picture.
 */
export const useShownPart = create<Record<string, ShownPart>>(() => ({}));

export function showPart(photoId: string, report: PartReport) {
  const last = useShownPart.getState()[photoId];
  useShownPart.setState({ [photoId]: withPiece(last, report) });
}

const sameBox = (a: PixelBox, b: PixelBox) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** What of `box` is in `of`; null when nothing is. */
function within(box: PixelBox, of: PixelBox): PixelBox | null {
  const x = Math.max(box.x, of.x);
  const y = Math.max(box.y, of.y);
  const width = Math.min(box.x + box.width, of.x + of.width) - x;
  const height = Math.min(box.y + box.height, of.y + of.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** `box` added to what is there, and what lies under it left out. */
const added = (
  there: readonly PixelBox[],
  box: PixelBox,
): readonly PixelBox[] => [
  ...there.filter((each) => {
    const under = within(each, box);
    return !under || !sameBox(under, each);
  }),
  box,
];

/**
 * What the stage shows once `report` came: that alone when it is all of
 * what is on the screen; a piece of it, laid over what showed there before,
 * the part of that still seen when the view moved.
 */
function withPiece(
  last: ShownPart | undefined,
  { picture, piece, ...report }: PartReport,
): ShownPart {
  if (!piece) return { ...report, picture };
  const { of } = piece;
  const { x, y, width, height, whole } = report;
  const box = { x, y, width, height };
  // Of another step's picture, or gone from the stage: nothing to lay it over.
  const before =
    last?.key === report.key &&
    last.whole.width === whole.width &&
    last.whole.height === whole.height &&
    last.picture.width > 0 &&
    last.latest?.picture.width !== 0
      ? last
      : undefined;
  const same =
    before && sameBox(before, of) && before.picture instanceof OffscreenCanvas
      ? before.picture
      : null;
  const canvas = same ?? new OffscreenCanvas(of.width, of.height);
  const context = canvas.getContext('2d');
  const lay = (each: NonNullable<ShownPart['latest']>) => {
    // In its place, not over it: the photo may let what is under it through.
    context?.clearRect(each.x - of.x, each.y - of.y, each.width, each.height);
    context?.drawImage(each.picture, each.x - of.x, each.y - of.y);
  };
  if (before && !same) {
    context?.drawImage(before.picture, before.x - of.x, before.y - of.y);
  }
  const latest = { ...box, picture };
  if (before?.latest) {
    if (!same || !sameBox(before.latest, box)) lay(before.latest);
    before.latest.picture.close();
  }
  if (piece.last) {
    lay(latest);
    picture.close();
  }
  const kept = before
    ? (before.there ?? [before]).flatMap((each) => within(each, of) ?? [])
    : [];
  const there = added(kept, box);
  const all = piece.last || there.some((each) => sameBox(each, of));
  // What was all there stays so as more is laid over it.
  const full = all || (!!same && !before?.there);
  return {
    ...report,
    ...of,
    picture: canvas,
    ...(full ? {} : { there }),
    ...(piece.last ? {} : { latest }),
  };
}

/** The picture after the step `key` is here, made from `chain`: a part of another one goes. */
export function pictureHere(photoId: string, key: string, chain: string) {
  const part = useShownPart.getState()[photoId];
  if (part?.key === key && part.chain !== chain) forgetPart(photoId);
}

/** The photo closed, or the stage has the whole picture. */
export function forgetPart(photoId: string) {
  if (!useShownPart.getState()[photoId]) return;
  const { [photoId]: _gone, ...rest } = useShownPart.getState();
  useShownPart.setState(rest, true);
}
