import {
  type CropFrame,
  cropShown,
  type Edit,
  levelBy,
  type PhotoDocument,
  setCrop,
  startCropOver,
  straightenAlong,
  straightenTo,
  type TurnBy,
  type TurnEdges,
  turnPhoto,
} from '@photo/doc';
import {
  cropGroundOf,
  findLevel,
  type Photo,
  translate,
  usePhotoStore,
} from '@photo/editor';
import { parseAspect, type Rect, type Size } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { useFraming } from '../../../shared/model/framing';
import { onItsSide } from '../lib/frame';

/*
 * What a person does with the crop in hand: each one edit, on the photo at
 * once. Nothing is in the document until one of them changes it.
 */

type Make = (photo: PhotoDocument, others: string[]) => Edit<unknown> | null;

/** `key`: those one after another are one undo (an arrow key held). */
const edit = (photoId: string, make: Make, key?: string) =>
  usePhotoStore.getState().edit(photoId, (photo, others) => {
    const made = make(photo, others);
    return made && key ? { ...made, key } : made;
  });

/** The frame of the photo as it is turned now, and what it is on. */
export function useCropped(photo: Photo): {
  /** 0–1 of what it is on. */
  shown: Rect;
  frame: CropFrame;
  size: Size;
  /** Width over height of the ratio held, in pixels; 0: any. */
  ratio: number;
} {
  const angle = useFraming((s) => (s.photoId === photo.id ? s.angle : null));
  return croppedOf(photo, angle);
}

function croppedOf(photo: Photo, angle: number | null = null) {
  const ground = cropGroundOf(photo, angle);
  const size = ground.size ?? photo.source;
  const { frame } = ground;
  return {
    frame,
    size,
    shown: cropShown(frame, size),
    ratio: parseAspect(frame.aspect),
  };
}

const photoNow = (photoId: string) =>
  usePhotoStore.getState().photos[photoId] ?? null;

export const putFrame = (photoId: string, area: Rect, key?: string) =>
  edit(photoId, (photo, others) => setCrop(photo, { area }, others), key);

export const putAspect = (photoId: string, aspect: string) =>
  edit(photoId, (photo, others) => setCrop(photo, { aspect }, others));

/** The frame's shape on its side: its ratio, or any shape it has. */
export function turnShape(photoId: string) {
  const photo = photoNow(photoId);
  if (!photo) return;
  const { frame, shown, size } = croppedOf(photo);
  const [width, height] = frame.aspect.split(':');
  if (height) putAspect(photoId, `${height}:${width}`);
  else putFrame(photoId, onItsSide(shown, size));
}

export const putAngle = (photoId: string, angle: number, key?: string) =>
  edit(photoId, (photo, others) => straightenTo(photo, { angle }, others), key);

export const putEdges = (photoId: string, edges: TurnEdges) =>
  edit(photoId, (photo, others) => straightenTo(photo, { edges }, others));

export const turn = (photoId: string, by: TurnBy) =>
  edit(photoId, (photo, others) => turnPhoto(photo, by, others));

export const startOver = (photoId: string) => edit(photoId, startCropOver);

/** Makes a line drawn on the photo level, or upright when it is nearer that. */
export function levelAlong(
  photoId: string,
  { a, b }: { a: { x: number; y: number }; b: { x: number; y: number } },
) {
  const photo = photoNow(photoId);
  if (!photo) return;
  const { size } = croppedOf(photo);
  drawLevel(false);
  edit(photoId, (now, others) => straightenAlong(now, a, b, size, others));
}

/** What of the crop's options is on: a line being drawn, the level looked for, the rest of the shapes open. */
export const useCropHand = create<{
  drawing: boolean;
  finding: string | null;
  more: boolean;
}>(() => ({ drawing: false, finding: null, more: false }));

export const drawLevel = (drawing: boolean) =>
  useCropHand.setState({ drawing });

export const showMore = (more: boolean) => useCropHand.setState({ more });

/** Levels the photo by its own horizon and edges; says so where there are none to go by. */
export async function levelItself(photoId: string) {
  drawLevel(false);
  useCropHand.setState({ finding: photoId });
  const wanted = () => useCropHand.getState().finding === photoId;
  const said = await findLevel(photoId, { wanted }).catch(
    () => ({ problem: 'none' }) as const,
  );
  if (!wanted()) return;
  useCropHand.setState({ finding: null });
  if ('problem' in said) {
    if (said.problem === 'gone') return;
    toast.add({
      type: 'info',
      title: translate('No clear horizon was found'),
      description: translate(
        'The photo is as it was. Draw a line along something level instead.',
      ),
    });
    return;
  }
  const done = edit(photoId, (photo, others) =>
    levelBy(photo, said.found, others),
  );
  if (!done) {
    toast.add({ type: 'info', title: translate('The photo is level already') });
  }
}

/** The crop is put down: nothing of it is under way any more. */
export const letGo = () =>
  useCropHand.setState({ drawing: false, finding: null });
