import { trackAt } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import type { PhotoDocument } from '../../src';
import {
  addMotion,
  addTransition,
  audioMix,
  clipGaps,
  closeGaps,
  detachSound,
  mediaClips,
  moveClips,
  placeAudio,
  placeVideo,
  removeClips,
  setClipSound,
  setClipSpeed,
  setTimeline,
  setTrack,
  splitClips,
  timelineDocument,
  timelineOf,
  trimClip,
  videoMoments,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** Clips of a video each, one after the other. */
function film(...lengths: number[]) {
  let photo: PhotoDocument = EMPTY;
  lengths.forEach((duration, i) => {
    photo = after(
      photo,
      placeVideo(
        photo,
        {
          videoId: `clip-${i}`,
          stillId: `still-${i}`,
          video: { width: 320, height: 180, duration },
          frame: { width: 320, height: 180 },
          name: `Clip ${i}`,
        },
        [],
      ),
    );
  });
  return photo;
}

const spans = (photo: PhotoDocument) =>
  mediaClips(photo).map(({ start, end, from }) => [start, end, from]);
const lengthOf = (photo: PhotoDocument) => timelineOf(photo)?.timeline.duration;
const idOf = (photo: PhotoDocument, k: number) => mediaClips(photo)[k].id;

/** Which picture of which file is seen in every frame. */
const seen = (photo: PhotoDocument, fps = 30) =>
  Array.from({ length: Math.round((lengthOf(photo) ?? 0) * fps) }, (_, i) =>
    videoMoments(photo, i / fps).map(
      ({ video, seconds }) => `${video}@${Math.floor(seconds * fps + 0.02)}`,
    ),
  );

describe('a clip of a file, pulled by an end', () => {
  it('shows less of it, what is seen where it was', () => {
    const photo = film(4);
    const id = idOf(photo, 0);
    const later = after(photo, trimClip(photo, id, 'start', 1));
    expect(spans(later)).toEqual([[1, 4, 1]]);
    expect(videoMoments(later, 2)).toEqual(videoMoments(photo, 2));
    // Pulled back out, it is as it was, and no further than the file goes.
    const back = after(later, trimClip(later, id, 'start', -3));
    expect(spans(back)).toEqual([[0, 4, 0]]);
    expect(trimClip(photo, id, 'end', 9)).toBeNull();
  });

  it('takes the timeline’s end along with the last', () => {
    const photo = film(4, 3);
    const id = idOf(photo, 1);
    const shorter = after(photo, trimClip(photo, id, 'end', 5));
    expect(lengthOf(shorter)).toBe(5);
    const again = after(shorter, trimClip(shorter, id, 'end', 6.5));
    expect(lengthOf(again)).toBe(6.5);
    // One not at the end leaves it.
    const first = after(photo, trimClip(photo, idOf(photo, 0), 'end', 2));
    expect(lengthOf(first)).toBe(7);
  });

  it('counts in the file’s own time at a speed', () => {
    let photo = film(4);
    const id = idOf(photo, 0);
    photo = after(photo, setClipSpeed(photo, id, 200));
    expect(spans(photo)).toEqual([[0, 2, 0]]);
    const later = after(photo, trimClip(photo, id, 'start', 0.5));
    expect(spans(later)).toEqual([[0.5, 2, 1]]);
  });

  it('stays where it was however often it is pulled', () => {
    let photo = film(10);
    const id = idOf(photo, 0);
    photo = after(photo, setClipSpeed(photo, id, 150));
    const was = videoMoments(photo, 5)[0].seconds;
    for (let k = 1; k <= 200; k++) {
      photo = after(
        photo,
        trimClip(photo, id, 'start', 0.01 + ((k * 0.0333) % 4)),
      );
    }
    expect(videoMoments(photo, 5)[0].seconds).toBeCloseTo(was, 3);
  });
});

describe('a clip cut in two', () => {
  it('shows every frame it did', () => {
    const photo = film(4);
    for (const t of [1, 1.0667, 2.0333, 3.9]) {
      const two = after(photo, splitClips(photo, [idOf(photo, 0)], t));
      expect(mediaClips(two)).toHaveLength(2);
      expect(seen(two)).toEqual(seen(photo));
      expect(lengthOf(two)).toBe(4);
    }
  });

  it('is two layers of one name, the second selected', () => {
    const photo = film(4);
    const edit = splitClips(photo, [idOf(photo, 0)], 1);
    const two = after(photo, edit);
    const [first, second] = mediaClips(two);
    expect(edit?.result).toEqual([second.id]);
    expect(two.groups[second.id].name).toBe(two.groups[first.id].name);
    expect(two.selection).toMatchObject({ kind: 'step' });
  });

  it('moves on as it did, its fades at its ends', () => {
    let photo = film(4);
    const id = idOf(photo, 0);
    photo = after(photo, addMotion(photo, id, 'pan-left'));
    const whole = timelineOf(photo)?.timeline.tracks[0];
    photo = after(photo, setTrack(photo, id, { fadeIn: 0.5, fadeOut: 0.5 }));
    const two = after(photo, splitClips(photo, [id], 2));
    const [a, b] = mediaClips(two).map((clip) =>
      timelineOf(two)?.timeline.tracks.find((each) => each.id === clip.id),
    );
    expect(a).toMatchObject({ end: 2, fadeIn: 0.5 });
    expect(a?.fadeOut).toBeUndefined();
    expect(b).toMatchObject({ start: 2, end: 4, fadeOut: 0.5 });
    expect(b?.fadeIn).toBeUndefined();
    for (const [part, times] of [
      [a, [0.6, 1.3, 1.9]],
      [b, [2, 2.7, 3.4]],
    ] as const) {
      for (const t of times) {
        expect(part && trackAt(part, t, 4)).toEqual(
          whole && trackAt(whole, t, 4),
        );
      }
    }
  });

  it('is one sound still', () => {
    const photo = after(
      EMPTY,
      placeAudio(EMPTY, { audioId: 'song', duration: 6, name: 'Song' }, []),
    );
    const two = after(photo, splitClips(photo, [idOf(photo, 0)], 2.5));
    expect(audioMix(two)).toMatchObject([
      { at: 0, from: 0, length: 2.5 },
      { at: 2.5, from: 2.5, length: 3.5 },
    ]);
  });

  it('is not cut where it is not on, or at its end', () => {
    const photo = film(4);
    expect(splitClips(photo, [idOf(photo, 0)], 0)).toBeNull();
    expect(splitClips(photo, [idOf(photo, 0)], 3.99)).toBeNull();
  });
});

describe('gaps', () => {
  it('are closed, what is over a clip going along', () => {
    let photo = film(4, 3);
    const [first, second] = [idOf(photo, 0), idOf(photo, 1)];
    const words = layered(photo, 'layer:shape');
    photo = words.photo;
    const over = photo.steps.find((step) => step.id === words.id)
      ?.groupId as string;
    photo = after(photo, setTrack(photo, over, { start: 5, end: 6 }));
    photo = after(photo, trimClip(photo, first, 'end', 2));
    photo = after(photo, trimClip(photo, first, 'start', 1));
    expect(clipGaps(photo)).toEqual([
      { start: 0, end: 1 },
      { start: 2, end: 4 },
    ]);
    const closed = after(photo, closeGaps(photo));
    expect(spans(closed)).toEqual([
      [0, 1, 1],
      [1, 4, 0],
    ]);
    expect(lengthOf(closed)).toBe(4);
    const tracks = timelineOf(closed)?.timeline.tracks;
    expect(tracks?.find(({ id }) => id === over)).toMatchObject({
      start: 2,
      end: 3,
    });
    expect(tracks?.find(({ id }) => id === second)).toMatchObject({ end: 4 });
    expect(closeGaps(closed)).toBeNull();
  });
});

describe('a clip taken off', () => {
  it('goes with its track, the timeline no longer than the rest', () => {
    const photo = film(4, 3);
    const one = after(photo, removeClips(photo, [idOf(photo, 1)]));
    expect(lengthOf(one)).toBe(4);
    expect(timelineOf(one)?.timeline.tracks).toHaveLength(1);
  });

  it('may be a sound', () => {
    const photo = film(4);
    const loud = after(
      photo,
      placeAudio(
        photo,
        { audioId: 'song', duration: 9, name: 'Song', at: 1 },
        [],
      ),
    );
    const song = mediaClips(loud)[1];
    expect(song).toMatchObject({ kind: 'sound', start: 1, end: 4 });
    const quiet = after(loud, removeClips(loud, [song.id]));
    expect(mediaClips(quiet)).toHaveLength(1);
    expect(timelineOf(quiet)?.timeline.tracks).toHaveLength(1);
  });
});

describe('a clip’s speed', () => {
  it('moves what comes after it', () => {
    const photo = film(4, 3);
    const fast = after(photo, setClipSpeed(photo, idOf(photo, 0), 200));
    expect(spans(fast)).toEqual([
      [0, 2, 0],
      [2, 5, 0],
    ]);
    expect(lengthOf(fast)).toBe(5);
  });

  it('plays what was left of it, no more', () => {
    let photo = film(4);
    const id = idOf(photo, 0);
    photo = after(photo, trimClip(photo, id, 'end', 2));
    const slow = after(photo, setClipSpeed(photo, id, 50));
    expect(spans(slow)).toEqual([[0, 4, 0]]);
    expect(audioMix(slow)[0]).toMatchObject({ rate: 0.5, length: 4 });
  });
});

describe('one clip going over into the next', () => {
  const cross = (photo: PhotoDocument, k: number, seconds = 1) =>
    addTransition(photo, idOf(photo, k), {
      kind: 'cross-fade',
      at: 'start',
      seconds,
    });

  it('shows more of both where their files have it, all else in its place', () => {
    let photo = film(4, 4);
    const [first, second] = [idOf(photo, 0), idOf(photo, 1)];
    photo = after(photo, trimClip(photo, first, 'end', 3));
    photo = after(photo, trimClip(photo, second, 'start', 5));
    photo = after(photo, closeGaps(photo));
    const crossed = after(photo, cross(photo, 1));
    expect(spans(crossed)).toEqual([
      [0, 3.5, 0],
      [2.5, 6, 0.5],
    ]);
    // What was seen before and after it is where it was.
    expect(videoMoments(crossed, 1)).toEqual(videoMoments(photo, 1));
    expect(videoMoments(crossed, 5)).toEqual(videoMoments(photo, 5));
    // The sound goes over too, both ways.
    expect(audioMix(crossed)).toMatchObject([{ fadeOut: 1 }, { fadeIn: 1 }]);
  });

  it('comes earlier with all after it where there is no more of them', () => {
    const photo = film(4, 4, 2);
    const crossed = after(photo, cross(photo, 1));
    expect(spans(crossed)).toEqual([
      [0, 4, 0],
      [3, 7, 0],
      [7, 9, 0],
    ]);
    expect(lengthOf(crossed)).toBe(9);
  });

  it('is of two sounds, never of a sound and a picture', () => {
    let photo = film(4);
    const song = placeAudio(
      photo,
      { audioId: 'a', duration: 4, name: 'A', at: 0 },
      [],
    );
    photo = after(photo, song);
    photo = after(photo, splitClips(photo, [song?.result as string], 2));
    const [, , second] = mediaClips(photo);
    const crossed = after(
      photo,
      addTransition(photo, second.id, {
        kind: 'cross-fade',
        at: 'start',
        seconds: 1,
      }),
    );
    expect(audioMix(crossed).slice(1)).toMatchObject([
      { at: 0, end: 2.5, fadeOut: 1 },
      { at: 1.5, end: 4, fadeIn: 1, from: 1.5 },
    ]);
    expect(cross(photo, 0)).toBeNull();
  });
});

describe('clips moved', () => {
  it('take the timeline on with the last video, a long song staying as long', () => {
    let photo = film(4);
    photo = after(
      photo,
      placeAudio(photo, { audioId: 'song', duration: 9, name: 'Song' }, []),
    );
    const [video, song] = mediaClips(photo);
    const later = after(photo, moveClips(photo, [video.id], 2));
    expect(lengthOf(later)).toBe(6);
    const over = after(photo, moveClips(photo, [song.id], 1));
    expect(lengthOf(over)).toBe(4);
    expect(
      timelineOf(over)?.timeline.tracks.find(({ id }) => id === song.id),
    ).toMatchObject({ start: 1, end: 10 });
  });
});

describe('a video’s own sound', () => {
  it('is louder, softer, and as high as is said', () => {
    const photo = film(4);
    const id = idOf(photo, 0);
    const soft = after(
      photo,
      setClipSound(photo, id, { volume: 40, keepsPitch: false }),
    );
    expect(audioMix(soft)[0]).toMatchObject({ volume: 0.4, keepsPitch: false });
    expect(setClipSound(soft, id, { volume: 40 })).toBeNull();
  });

  it('goes by itself, heard as it was', () => {
    let photo = film(4);
    const id = idOf(photo, 0);
    photo = after(photo, trimClip(photo, id, 'start', 1));
    const { stepId: _, ...was } = audioMix(photo)[0];
    const edit = detachSound(photo, id);
    const apart = after(photo, edit);
    expect(audioMix(apart)).toHaveLength(1);
    expect(audioMix(apart)[0]).toMatchObject({ ...was, stepId: edit?.result });
    expect(detachSound(apart, id)).toBeNull();
  });
});

it('a timeline made for clips by hand keeps its own length', () => {
  let photo = film(4);
  photo = after(photo, setTimeline(photo, { duration: 6 }));
  const cut = after(photo, trimClip(photo, idOf(photo, 0), 'end', 2));
  expect(lengthOf(cut)).toBe(6);
  expect(timelineDocument(cut, 3).steps.length).toBe(cut.steps.length);
});
