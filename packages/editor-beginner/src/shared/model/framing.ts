import { CROP_TOOL, type PhotoDocument, sameDrawn } from '@photo/doc';
import {
  cropGroundOf,
  type Photo,
  pictureOnPhoto,
  pictureWithSoon,
  stepMade,
  usePhotoStore,
  wholePhoto,
} from '@photo/editor';
import { renderEngine } from '@photo/engine';
import { create } from 'zustand';

/*
 * The photo while its crop is in hand: a picture of all of it, level, and
 * the one it shows itself, each put where it lies on the photo as it is
 * turned now. So a frame, a turn or an angle is there at once, and nothing
 * is drawn for one but what the photo then is. Neither is an edit, and both
 * go when the crop is put down, once the photo itself is drawn.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** A picture, and the photo it was drawn of. */
export type Kept = { picture: ImageBitmap; of: Steps };

type Framing = {
  /** The photo whose crop is in hand. */
  photoId: string | null;
  /** All of it, level: no model is run for it. */
  whole: Kept | null;
  /** As it shows, with what models made. `early`: from its first picture, a smaller one. */
  own: (Kept & { early: boolean }) | null;
  /** What its ruler says while it is dragged; null: what the photo has. */
  angle: number | null;
  /** What stands in for the photo until it is drawn as it was left. */
  left: { photoId: string; pictures: Kept[]; of: Steps } | null;
};

const NONE: Framing = {
  photoId: null,
  whole: null,
  own: null,
  angle: null,
  left: null,
};

export const useFraming = create<Framing>(() => NONE);

/** The long side of the picture taken of the photo as it is. */
const COPY_SIDE = 2048;
/** Frames the stage takes to show a picture that was just made. */
const SHOWN_IN = 3;

const stageShows = async () => {
  for (let i = 0; i < SHOWN_IN; i++) {
    await new Promise((next) => requestAnimationFrame(next));
  }
};

/** Changes what is kept, and lets go of the pictures that nothing holds then. */
function keep(next: Partial<Framing>) {
  const held = ({ whole, own, left }: Framing) =>
    [whole, own, ...(left?.pictures ?? [])].flatMap(
      (each) => each?.picture ?? [],
    );
  const before = held(useFraming.getState());
  useFraming.setState(next);
  const after = new Set(held(useFraming.getState()));
  for (const picture of new Set(before)) {
    if (!after.has(picture)) picture.close();
  }
}

const same = (a: Steps, b: Steps) =>
  a.steps === b.steps && a.groups === b.groups;

/** Whether the photo as it is needs nothing in its place: all of it shows, as it was drawn. */
export function showsItself(photo: Photo): boolean {
  const { own, angle } = useFraming.getState();
  return (
    angle === null &&
    (!own || same(own.of, photo)) &&
    cropGroundOf(photo, null).plain
  );
}

/** Keeps the pictures of a photo whose crop was taken in hand, until what this gives is called. */
export function startFraming(photoId: string): () => void {
  const now = () => usePhotoStore.getState().photos[photoId];
  let going = true;
  /** What of the photo is being drawn whole now, and how it is called off. */
  let drawing: { of: Steps; stop: () => void } | null = null;
  keep({ ...NONE, photoId });

  /** The photo's own picture, once it is drawn as it is. */
  const takeOwn = async () => {
    const photo = now();
    if (!photo) return;
    const last = photo.steps.at(-1)?.id ?? 'source';
    if (!(await stepMade(photoId, last))) return;
    const asIs = () => going && !!now() && same(now(), photo);
    if (!asIs()) return;
    const early = !!usePhotoStore.getState().computing[photoId];
    const picture = await renderEngine
      .frame(photoId, last, { maxSide: COPY_SIDE, preview: true })
      .catch(() => null);
    if (!picture) return;
    // The stage draws it by itself meanwhile: seen without a gap.
    if (useFraming.getState().own) await stageShows();
    if (!asIs()) return picture.close();
    const { steps, groups } = photo;
    const own = { picture, of: { steps, groups }, early };
    // All of the photo as it is: there is nothing else to draw.
    if (!wholeOf(photo)) keep({ own, whole: own });
    else keep({ own });
  };

  /** All of the photo, level, when that isn't the photo as it is. */
  const wholeOf = (photo: Photo) => {
    const made = wholePhoto(photo, CROP_TOOL);
    return made && !sameDrawn(made.of, photo) ? made : null;
  };
  const takeWhole = () => {
    const photo = now();
    if (!photo) return;
    const made = wholeOf(photo);
    const { whole } = useFraming.getState();
    if (drawing && made && sameDrawn(drawing.of, made.of)) return;
    drawing?.stop();
    drawing = null;
    if (!made || (whole && sameDrawn(whole.of, made.of))) return;
    let wanted = true;
    drawing = {
      of: made.of,
      stop: () => {
        wanted = false;
      },
    };
    void pictureWithSoon(
      photoId,
      () => made.photo,
      () => wanted && going,
    ).then((picture) => {
      if (!picture) return;
      drawing = null;
      keep({ whole: { picture, of: made.of } });
    });
  };

  void takeOwn();
  takeWhole();
  const stop = usePhotoStore.subscribe((state, was) => {
    const photo = state.photos[photoId];
    const before = was.photos[photoId];
    if (!photo) return;
    if (!before || !same(photo, before)) {
      void takeOwn();
      takeWhole();
    } else if (
      !state.computing[photoId] &&
      was.computing[photoId] &&
      useFraming.getState().own?.early !== false
    ) {
      // Drawn in full since: what the frame is judged on is that.
      void takeOwn();
    }
  });
  return () => {
    stop();
    going = false;
    drawing?.stop();
    leave(photoId);
  };
}

/** The crop is put down: what was in its frame stands there until the photo is drawn so. */
function leave(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  const { whole, own } = useFraming.getState();
  if (!photo || showsItself(photo)) return keep(NONE);
  const { steps, groups } = photo;
  const of = { steps, groups };
  const pictures = [whole, own].flatMap((each) =>
    each && pictureOnPhoto(photo, each.of, of) ? each : [],
  );
  if (!pictures.length) return keep(NONE);
  const left = { photoId, pictures, of };
  keep({ ...NONE, left });
  const go = async () => {
    await stepMade(photoId, steps.at(-1)?.id ?? 'source');
    await stageShows();
    if (useFraming.getState().left === left) keep({ left: null });
  };
  void go();
}

/** What the ruler says while it is dragged; null: it was let go. */
export const holdAngle = (angle: number | null) =>
  useFraming.setState({ angle });
