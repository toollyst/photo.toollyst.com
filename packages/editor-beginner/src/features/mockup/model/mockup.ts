import {
  type FlowProblem,
  isStepLocked,
  type LayWhere,
  layFlow,
  layOn,
  MOCKUP_STRENGTH,
  type Mockup,
  type MockupChange,
  mockupOf,
  ownStepOf,
  type PhotoDocument,
  selectedThing,
  setMockup,
  stepZone,
  takeOffFace,
} from '@photo/doc';
import {
  commitFlow,
  findFlow,
  layerFrame,
  msg,
  type Photo,
  photoPorts,
  selectOne,
  stopFinding,
  toldChanged,
  translate,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import { isFace, type Size, type Surface, surfaceOf } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

/*
 * What is selected laid on something in the photo by hand: which it is, the
 * face it lies on and where on it, and what changes them.
 */

/** Whether a hand moves the art on the face, or the face itself. */
export type Hand = 'art' | 'face';
export const useMockupHand = create<{ hand: Hand }>(() => ({ hand: 'art' }));

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** What is selected on the photo that can be laid on a face, by its ids; empty when nothing is. */
export function toLay(photo: Photo): readonly string[] {
  const picked = usePicked.getState();
  if (picked.photoId === photo.id && picked.ids.length > 1) return picked.ids;
  const { selection } = photo;
  if (selection.kind === 'group') {
    return photo.groups[selection.groupId]?.board ? [selection.groupId] : [];
  }
  const thing = selectedThing(photo);
  return thing && stepZone(thing) === 'layer' && !thing.photoSide
    ? [thing.id]
    : [];
}

/** The mockup that is selected, or that what is selected is in. */
export const mockupOn = (photo: PhotoDocument & Pick<Photo, 'id'>) => {
  const [id, ...more] = toLay(photo as Photo);
  return id && !more.length ? mockupOf(photo, id) : null;
};

/** Whether something is selected that can be laid, or is. */
export function canLay(photoId: string): boolean {
  const photo = photoOf(photoId);
  if (!photo) return false;
  if (mockupOn(photo)) return true;
  const ids = toLay(photo);
  return (
    ids.length > 0 &&
    ids.every((id) => {
      const step = photo.groups[id]
        ? ownStepOf(photo, id)
        : photo.steps.find((each) => each.id === id);
      return !!step && !isStepLocked(photo, step);
    })
  );
}

const say = (title: string, description: string) =>
  toast.add({
    type: 'info',
    title: translate(title),
    description: translate(description),
  });

const LOCKED = [
  msg('This layer can’t be laid'),
  msg('It is locked, or there is nothing on it.'),
] as const;

function sayWhy({ problem }: FlowProblem | { problem: 'changed' }) {
  if (problem === 'empty') {
    say(
      msg('Nothing to lay it on was found there'),
      msg('Press the thing in its middle, or place the corners by hand.'),
    );
  } else say(...LOCKED);
}

/** Lays what is selected on what is there, once its face is found. */
export async function layBy(photoId: string, where: LayWhere) {
  const photo = photoOf(photoId);
  if (!photo) return;
  const ids = toLay(photo);
  const outcome = await findFlow(
    photoId,
    'object',
    (now) => layFlow(now, ids, where, photoPorts(photoId)),
    (flow) => commitFlow(photoId, flow, { live: true }),
  );
  if (!outcome) return;
  if (!outcome.done) {
    if (!toldChanged(outcome)) sayWhy(outcome.problem);
    return;
  }
  select(photoId, outcome.result);
  // One with no face of its own has a box, to be put right.
  const made = photoOf(photoId);
  const mockup = made && mockupOf(made, outcome.result);
  useMockupHand.setState({
    hand: mockup && Number(mockup.folds?.values.horizontal) ? 'face' : 'art',
  });
}

const select = (photoId: string, groupId: string) =>
  selectOne(photoId, { kind: 'group', groupId });

/** Lays it on an upright face in the middle of the photo, whose corners a hand puts right. */
export function layByHand(photoId: string) {
  stopFinding();
  const photo = photoOf(photoId);
  if (!photo) return;
  const frame = layerFrame(photo);
  const half = Math.min(frame.width, frame.height) / 4;
  const [x, y] = [frame.width / 2, frame.height / 2];
  const face: Surface = {
    corners: [
      [x - half, y - half],
      [x + half, y - half],
      [x + half, y + half],
      [x - half, y + half],
    ],
    frame,
  };
  const made = usePhotoStore
    .getState()
    .edit(photoId, (now) => layOn(now, toLay(now as Photo), { face }, frame));
  if (made === undefined) {
    say(...LOCKED);
    return;
  }
  select(photoId, made);
  useMockupHand.setState({ hand: 'face' });
}

const edit = <R>(
  photoId: string,
  make: (now: PhotoDocument, frame: Size) => ReturnType<typeof setMockup> | R,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => make(now, layerFrame(now as Photo)) as never);

/** Changes the mockup: where the art lies, its face, how it is printed. `live`: a hand goes on with it. */
export const putMockup = (
  photoId: string,
  id: string,
  change: MockupChange,
  live = false,
) =>
  edit(photoId, (now, frame) => {
    const made = setMockup(now, id, change, frame);
    return made && { ...made, live, key: live ? made.key : undefined };
  });

/** Its face with one of its points moved to a place (pixels); as it was where that is none. */
export function putFacePoint(
  photoId: string,
  { id, laid }: Mockup,
  frame: Size,
  index: number,
  [x, y]: readonly [number, number],
  live = false,
) {
  const face = [...laid.face];
  face[index * 2] = x / frame.width;
  face[index * 2 + 1] = y / frame.height;
  const surface = surfaceOf(face, frame);
  if (surface && isFace(surface)) putMockup(photoId, id, { face }, live);
}

/** What the thing is like: a wall, a cup, cloth. */
export type FaceKind = 'flat' | 'round' | 'cloth';

export const kindOf = ({ laid, folds }: Mockup): FaceKind =>
  laid.face.length === 12
    ? 'round'
    : Number(folds?.values.horizontal)
      ? 'cloth'
      : 'flat';

/** How far a face made round by hand bulges, of its width. */
const BULGE = 0.12;

/** Its face taken for another kind: its corners stay. One undo. */
export function setKind(photoId: string, mockup: Mockup, kind: FaceKind) {
  if (kindOf(mockup) === kind) return;
  edit(photoId, (now, frame) => {
    const corners = mockup.laid.face.slice(0, 8);
    const face =
      kind === 'round' ? [...corners, ...bulgeOf(corners, frame)] : corners;
    const strength = kind === 'cloth' ? MOCKUP_STRENGTH : 0;
    const made = setMockup(now, mockup.id, { face, strength }, frame);
    return made && { ...made, key: undefined, live: false };
  });
}

/** The middle of a ring's front at the top and the foot of a face, as far out as `BULGE`, down its sides. */
function bulgeOf(corners: readonly number[], frame: Size): number[] {
  const at = (i: number) => [
    corners[i * 2] * frame.width,
    corners[i * 2 + 1] * frame.height,
  ];
  const [tl, tr, br, bl] = [0, 1, 2, 3].map(at);
  const mid = (a: number[], b: number[]) => [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
  ];
  const [top, foot] = [mid(tl, tr), mid(bl, br)];
  const long = Math.hypot(foot[0] - top[0], foot[1] - top[1]) || 1;
  const wide = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]) * BULGE;
  const down = [(foot[0] - top[0]) / long, (foot[1] - top[1]) / long];
  return [top, foot].flatMap((p) => [
    (p[0] + down[0] * wide) / frame.width,
    (p[1] + down[1] * wide) / frame.height,
  ]);
}

/** Takes the art off its face, back to where it was. */
export const takeOff = (photoId: string, id: string) =>
  edit(photoId, (now) => takeOffFace(now, id));

/** The face art lies on, in the picture's pixels. */
export const faceOf = ({ laid }: Mockup, frame: Size) =>
  surfaceOf(laid.face, frame);
