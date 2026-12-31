import {
  clipGaps,
  closeGaps,
  mediaClips,
  type PhotoDocument,
  removeClips,
  splitClips,
} from '@photo/doc';
import {
  MEDIA_ACCEPT,
  type Photo,
  pickFiles,
  placeMedia,
  selectOne,
  translate,
  usePhotoStore,
  usePlayer,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

import { askMotion, editMotion, topIds, useMotion } from './motion';

/*
 * What is done to the clips that play a file: put on, cut in two at the
 * playhead, taken off, and the gaps between them closed.
 */

/** Picks one row's clip: a sound by itself, else its layer. */
export function pickClip(photo: Photo, id: string) {
  const isSound = mediaClips(photo).some(
    (clip) => clip.id === id && clip.kind === 'sound',
  );
  selectOne(
    photo.id,
    isSound
      ? { kind: 'output' }
      : photo.groups[id]
        ? { kind: 'group', groupId: id }
        : { kind: 'step', stepId: id },
  );
  useMotion.setState({ view: false, sounds: isSound ? [id] : [], keys: [] });
}

const photoNow = (photoId: string) => usePhotoStore.getState().photos[photoId];

/** Puts files on the timeline, a sound where the playhead is; the last of them is picked. */
export async function putOn(photoId: string, files: readonly File[]) {
  const placed = await placeMedia(photoId, files, usePlayer.getState().time);
  const photo = photoNow(photoId);
  const last = placed.at(-1);
  const clip = photo && mediaClips(photo).find(({ stepId }) => stepId === last);
  if (photo && clip) pickClip(photo, clip.id);
}

/** Asks for files, and puts them on. */
export async function pickMedia(photoId: string) {
  const files = await pickFiles({ accept: MEDIA_ACCEPT, multiple: true });
  if (files.length) await putOn(photoId, files);
}

/** What is cut at `t`: what is picked and on then, else the videos on then, else the sounds. */
export function cutAt(
  photo: PhotoDocument,
  picked: readonly string[],
  t: number,
): readonly string[] {
  if (picked.length) return splitClips(photo, picked, t) ? picked : [];
  const on = mediaClips(photo).filter(({ start, end }) => start < t && end > t);
  const videos = on.filter(({ kind }) => kind === 'video');
  const ids = (videos.length ? videos : on).map(({ id }) => id);
  return ids.length && splitClips(photo, ids, t) ? ids : [];
}

/** What is picked on the timeline: its layers, or its sounds. */
export function pickedClips(photo: Photo): readonly string[] {
  const { sounds } = useMotion.getState();
  const { selection } = photo;
  if (selection.kind === 'output') {
    const all = new Set(mediaClips(photo).map(({ id }) => id));
    return sounds.filter((id) => all.has(id));
  }
  if (selection.kind === 'step') return topIds(photo, [selection.stepId]);
  return selection.kind === 'group' ? topIds(photo, [selection.groupId]) : [];
}

/** Something asked of clips where there are none. */
const sayNone = () => {
  toast.add({
    type: 'info',
    title: translate('No video or sound on the timeline yet'),
    description: translate('Put one on with the + over the timeline.'),
  });
};

/** Opens what is set of a clip: of those picked, else of the one the playhead is on. */
export function askClip(photoId: string) {
  const photo = photoNow(photoId);
  if (!photo) return;
  const clips = mediaClips(photo);
  if (!clips.length) return sayNone();
  const picked = pickedClips(photo);
  if (!clips.some(({ id }) => picked.includes(id))) {
    const { time } = usePlayer.getState();
    const on = clips.find(({ start, end }) => time >= start && time < end);
    pickClip(photo, (on ?? clips[0]).id);
  }
  askMotion('clip');
}

/** Cuts clips in two where the playhead is; the parts after it are picked. */
export function splitHere(photoId: string, picked?: readonly string[]) {
  const photo = photoNow(photoId);
  if (!photo) return;
  const { time } = usePlayer.getState();
  const ids = cutAt(photo, picked ?? pickedClips(photo), time);
  if (!ids.length) {
    if (!mediaClips(photo).length) return sayNone();
    toast.add({
      type: 'info',
      title: translate('No clip to split here'),
      description: translate(
        'Put the playhead inside a clip, away from its ends.',
      ),
    });
    return;
  }
  const { edit } = usePhotoStore.getState();
  const made = edit(photoId, (now) => splitClips(now, ids, time));
  const now = photoNow(photoId);
  if (!now || !made?.length) return;
  if (made.length === 1) pickClip(now, made[0]);
  else if (!now.groups[made[0]]) useMotion.setState({ sounds: made });
}

/** Takes clips off; false when none of these plays a file. */
export function takeOff(photo: Photo, ids: readonly string[]): boolean {
  const clips = mediaClips(photo).filter(({ id }) => ids.includes(id));
  if (!clips.length) return false;
  editMotion(photo.id, (now) =>
    removeClips(
      now,
      clips.map(({ id }) => id),
    ),
  );
  useMotion.setState({ sounds: [] });
  return true;
}

export function closeUp(photoId: string) {
  const photo = photoNow(photoId);
  if (!photo) return;
  if (!mediaClips(photo).length) return sayNone();
  if (clipGaps(photo).length) editMotion(photoId, closeGaps);
  else {
    toast.add({
      type: 'info',
      title: translate('There are no gaps between the clips'),
    });
  }
}
