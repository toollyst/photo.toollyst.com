import {
  type EyesFrom,
  type EyesOpened,
  type Flow,
  type FoundFace,
  openEyesFlow,
  type PhotoDocument,
  type PhotoPorts,
} from '@photo/doc';
import {
  type EyeSide,
  type EyesAmiss,
  eyesFit,
  eyesShut,
  faceSimilarity,
  renderEngine,
  SAME_PERSON,
  type Size,
  sideLight,
} from '@photo/engine';

import {
  commitFlow,
  type FlowOutcome,
  layerFrame,
  layerFrameKey,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { loadPeople } from '../../../entities/work';
import { eachOf } from '../../../shared/lib/each-of';
import { findFaces, findIdentities } from '../../../shared/models';
import { libraryPhotos } from './library';
import { pictureOf } from './picture';

/*
 * The open eyes of a person who blinked, in their other photos: the open
 * ones and those of the library their face is known in, or all of it when
 * asked. They are looked for by who the person is and nothing else (never by
 * when a photo was taken, nor by which were taken together), and a person
 * picks the photo they come from. All of it on this device.
 */

/** How big a photo is looked at for faces, on its long side. */
const SCAN_SIDE = 1280;

/** A photo of the person with their eyes open. */
export type EyesFound = {
  /** The photo, as the library has it. */
  photo: string;
  name: string;
  /** Their face in it as taken, and how large it is. */
  points: readonly number[];
  of: Size;
  /** How far from this face it is: the least goes on best. And what may show. */
  off: number;
  amiss: EyesAmiss[];
  /** The face, to look at. */
  look: ImageBitmap;
};

/** Why there is nothing to look for with: the face is too small to be known. */
export type EyesUnknown = { unknown: true };

const middle = ({ x, y, width, height }: FoundFace['box']) => ({
  x: x + width / 2,
  y: y + height / 2,
});
const holds = (box: FoundFace['box'], { x, y }: { x: number; y: number }) =>
  x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;

/** A face with what is round it, square, at most `side` pixels. */
async function lookAt(
  picture: ImageBitmap,
  { x, y, width, height }: FoundFace['box'],
  side: number,
  round = 1.35,
) {
  const wide = Math.ceil(
    round * Math.max(width * picture.width, height * picture.height),
  );
  const left = Math.round((x + width / 2) * picture.width - wide / 2);
  const top = Math.round((y + height / 2) * picture.height - wide / 2);
  const out = Math.min(side, wide);
  const look = await createImageBitmap(picture, left, top, wide, wide, {
    resizeWidth: out,
    resizeHeight: out,
    resizeQuality: 'high',
  });
  return { look, left, top, wide };
}

/** Which side a face of a picture is lit from. */
async function litFrom(
  picture: ImageBitmap,
  points: readonly number[],
): Promise<number | null> {
  const { look, left, top, wide } = await lookAt(picture, boxOf(points), 160);
  const { width, height } = look;
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: true,
  });
  context?.drawImage(look, 0, 0);
  look.close();
  const data = context?.getImageData(0, 0, width, height).data;
  if (!data) return null;
  const there = points.map((n, i) =>
    i % 2
      ? (n * picture.height - top) / wide
      : (n * picture.width - left) / wide,
  );
  return sideLight(there, { width, height, data });
}

/** Who a face of an open photo is, as the face recognition model has it, and which side it is lit from; null for one too small. */
async function whoIs(
  photoId: string,
  { box }: Pick<FoundFace, 'box'>,
): Promise<{ vector: number[]; lit: number | null } | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const picture = await renderEngine.frame(photoId, layerFrameKey(photo), {
    maxSide: SCAN_SIDE,
  });
  try {
    const faces = await findIdentities(await createImageBitmap(picture));
    const face = faces.find((each) => holds(box, middle(each.box)));
    return (
      (face && {
        vector: face.vector,
        lit: await litFrom(picture, face.points),
      }) ??
      null
    );
  } finally {
    picture.close();
  }
}

/**
 * Looks for photos of the person a face of an open photo is, with the eyes
 * that are shut here open: `onFound` hears each as it is found. `known`: the
 * open photos and those their face is known in; `all`: the rest of the
 * library too. `onLooked` hears how many are done.
 */
export async function findOpenEyes(
  photoId: string,
  face: Pick<FoundFace, 'points' | 'box'>,
  {
    all = false,
    ids,
    sides,
    onFound,
    onLooked,
    signal,
  }: {
    all?: boolean;
    /** These photos and no others. */
    ids?: readonly string[];
    sides?: readonly EyeSide[];
    onFound: (found: EyesFound) => void;
    onLooked?: (done: number, total: number) => void;
    signal?: AbortSignal;
  },
): Promise<{ looked: number; left: number } | EyesUnknown> {
  const photo = usePhotoStore.getState().photos[photoId];
  const who = await whoIs(photoId, face);
  if (!photo || !who) return { unknown: true };
  const { vector } = who;
  const frame = layerFrame(photo);
  const to = { points: face.points, of: frame, lit: who.lit };
  const shut = sides ?? eyesShut(face.points, frame);
  const [items, people] = await Promise.all([libraryPhotos(), loadPeople()]);
  const others = items.filter(
    ({ id }) => id !== photoId && (!ids || ids.includes(id)),
  );
  const theirs = others.filter(
    ({ id, open }) =>
      open ||
      ids ||
      people.faces[id]?.some(
        (each) => faceSimilarity(each.vector, vector) >= SAME_PERSON,
      ),
  );
  // Whose faces are known, and none of them this one, needn't be looked at.
  const rest = others.filter(
    (each) => !theirs.includes(each) && people.scanned[each.id] === undefined,
  );
  const asked = all ? [...theirs, ...rest] : theirs;
  let done = 0;
  await eachOf(asked, renderEngine.glancesAtOnce() + 1, async (item) => {
    if (signal?.aborted) return;
    const picture = await pictureOf(item, SCAN_SIDE).catch(() => null);
    if (picture && !signal?.aborted) {
      // As many pixels as the photo has, unless only a small copy of it can be read.
      const whole =
        Math.max(picture.width, picture.height) >=
        Math.min(SCAN_SIDE, Math.max(item.width, item.height)) - 1;
      const { width, height } = whole ? item : picture;
      const of = { width, height };
      // The model takes the picture along.
      const faces = await findIdentities(await createImageBitmap(picture));
      const best = faces
        .map((each) => ({
          ...each,
          alike: faceSimilarity(each.vector, vector),
        }))
        .filter(({ alike }) => alike >= SAME_PERSON)
        .sort((a, b) => b.alike - a.alike)[0];
      const fit =
        best &&
        eyesFit(
          { points: best.points, of, lit: await litFrom(picture, best.points) },
          to,
          shut.length ? shut : undefined,
        );
      if (fit && !fit.amiss.includes('closed') && !signal?.aborted) {
        const { look } = await lookAt(picture, best.box, 192);
        onFound({
          photo: item.id,
          name: item.name,
          points: best.points,
          of,
          ...fit,
          look,
        });
      }
    }
    picture?.close();
    onLooked?.(++done, asked.length);
  });
  return { looked: done, left: all ? 0 : rest.length };
}

/** How many pixels a face is looked at again with: as many as the model takes, and to spare. */
const FINE_SIDE = 640;

/** A face's points found again on the face alone, at the photo's own size: a face small in its photo is told as finely as a large one. */
async function finer(
  picture: ImageBitmap,
  face: { points: readonly number[]; box: FoundFace['box'] },
): Promise<number[]> {
  const { look, left, top, wide } = await lookAt(
    picture,
    face.box,
    FINE_SIDE,
    1.7,
  );
  const found = await findFaces(look);
  // The one in the middle: another may be beside it.
  const off = (points: readonly number[]) =>
    Math.hypot(...middlePoint(points).map((at) => at - 0.5));
  const best = [...found].sort((a, b) => off(a) - off(b))[0];
  if (!best || off(best) > 0.2) return [...face.points];
  return best.map((n, i) =>
    i % 2
      ? (top + n * wide) / picture.height
      : (left + n * wide) / picture.width,
  );
}

/** The middle of all of a face's points. */
const middlePoint = (points: readonly number[]): [number, number] => {
  const sum = [0, 0];
  points.forEach((n, i) => {
    sum[i % 2] += n;
  });
  const count = points.length / 2 || 1;
  return [sum[0] / count, sum[1] / count];
};

/** The box round some points. */
function boxOf(points: readonly number[]): FoundFace['box'] {
  const xs = points.filter((_, i) => i % 2 === 0);
  const ys = points.filter((_, i) => i % 2 === 1);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** A library photo as taken, as many pixels as it has. */
async function wholePicture(id: string): Promise<ImageBitmap | null> {
  if (usePhotoStore.getState().photos[id]) {
    return renderEngine.frame(id, 'source', {});
  }
  return pictureOf({ id }, WHOLE).catch(() => null);
}
/** More than any picture has on a side. */
const WHOLE = 1 << 20;

/** The other photo can't be read now. */
export type EyesLost = { problem: 'lost' };

/**
 * The eyes found in another photo made ready for the face, as an edit to
 * make. The other photo is only read. `on`: the photo as it is to be edited
 * and its ports, when that isn't as it shows (an agent's draft).
 */
export async function eyesReady(
  photoId: string,
  face: Pick<FoundFace, 'points' | 'box'>,
  from: Pick<EyesFound, 'photo' | 'points'>,
  {
    sides,
    on,
  }: {
    sides?: readonly EyeSide[];
    on?: { document: PhotoDocument; ports: PhotoPorts };
  } = {},
): Promise<Flow<EyesOpened> | EyesLost> {
  const photo = usePhotoStore.getState().photos[photoId];
  const [picture, own] = await Promise.all([
    wholePicture(from.photo),
    photo ? renderEngine.frame(photoId, layerFrameKey(photo), {}) : null,
  ]);
  if (!photo || !picture || !own) {
    picture?.close();
    own?.close();
    return { problem: 'lost' };
  }
  try {
    const [points, theirs] = await Promise.all([
      finer(own, face),
      finer(picture, { points: from.points, box: boxOf(from.points) }),
    ]);
    const other: EyesFrom = {
      points: theirs,
      of: { width: picture.width, height: picture.height },
      async pixels(box) {
        const canvas = new OffscreenCanvas(box.width, box.height);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return null;
        context.drawImage(picture, -box.x, -box.y);
        const { data } = context.getImageData(0, 0, box.width, box.height);
        return { ...box, data };
      },
    };
    return await openEyesFlow(
      on?.document ?? photo,
      {
        face: { points: [...points], box: face.box },
        from: other,
        // Shut as they are at their own size, unless it was said.
        sides,
      },
      on?.ports ?? photoPorts(photoId),
    );
  } finally {
    picture.close();
    own.close();
  }
}

/** Puts the eyes found in another photo on the face: one undo. */
export async function openEyesFrom(
  photoId: string,
  face: Pick<FoundFace, 'points' | 'box'>,
  from: Pick<EyesFound, 'photo' | 'points'>,
  how: { sides?: readonly EyeSide[] } = {},
): Promise<FlowOutcome<EyesOpened> | { done: false; problem: EyesLost }> {
  const flow = await eyesReady(photoId, face, from, how);
  if ('problem' in flow && flow.problem === 'lost') {
    return { done: false, problem: flow };
  }
  return commitFlow(photoId, flow as Flow<EyesOpened>, { live: true });
}
