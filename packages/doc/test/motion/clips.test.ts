import { describe, expect, it } from 'vitest';
import type { PhotoDocument } from '../../src';
import {
  animateLayers,
  clipSpan,
  ENTRIES,
  easeKeys,
  keyAt,
  keyMoments,
  moveClips,
  moveKeys,
  removeKeys,
  STAYS,
  setKey,
  setTimeline,
  setTrack,
  timelineDocument,
  timelineOf,
  trimClip,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** Two layers on a timeline ten seconds long, the first on from 1 to 4. */
function scene() {
  let photo: PhotoDocument = EMPTY;
  const ids = [0.1, 0.5].map((x) => {
    const made = layered(photo, 'layer:shape', {
      values: {
        placement: { x, y: 0.3, width: 0.2, height: 0.2, rotation: 0 },
      },
    });
    photo = made.photo;
    return photo.steps.find((step) => step.id === made.id)?.groupId as string;
  });
  photo = after(photo, setTimeline(photo, { duration: 10 }));
  photo = after(photo, setTrack(photo, ids[0], { start: 1, end: 4 }));
  photo = after(photo, setKey(photo, ids[0], 'x', { t: 1, value: 0 }));
  photo = after(photo, setKey(photo, ids[0], 'x', { t: 3, value: 0.2 }));
  photo = after(photo, setKey(photo, ids[0], 'scale', { t: 3, value: 150 }));
  return { photo, ids };
}

const trackOf = (photo: PhotoDocument, id: string) =>
  timelineOf(photo)?.timeline.tracks.find((track) => track.id === id);

describe('clips by hand', () => {
  it('move with their keys, and stop at the ends', () => {
    const { photo, ids } = scene();
    const moved = after(photo, moveClips(photo, [ids[0]], 2));
    expect(clipSpan(moved, ids[0])).toEqual({ start: 3, end: 6 });
    expect(trackOf(moved, ids[0])?.keys?.x?.map(({ t }) => t)).toEqual([3, 5]);
    const last = after(photo, moveClips(photo, [ids[0]], 60));
    expect(clipSpan(last, ids[0])).toEqual({ start: 7, end: 10 });
    expect(moveClips(photo, [ids[1]], 1)).toBeNull();
  });

  it('are pulled by an end, never past the other', () => {
    const { photo, ids } = scene();
    expect(
      clipSpan(after(photo, trimClip(photo, ids[0], 'end', 9)), ids[0]),
    ).toEqual({ start: 1, end: 9 });
    expect(
      clipSpan(after(photo, trimClip(photo, ids[0], 'start', 9)), ids[0]),
    ).toEqual({ start: 3.95, end: 4 });
    // One with no track of its own yet.
    expect(
      clipSpan(after(photo, trimClip(photo, ids[1], 'start', 2)), ids[1]),
    ).toEqual({ start: 2, end: 10 });
  });
});

describe('keys by hand', () => {
  it('are a mark a moment, moved, eased and taken away together', () => {
    const { photo, ids } = scene();
    const marks = keyMoments(trackOf(photo, ids[0]));
    expect(marks.map(({ t, keys }) => [t, keys.length])).toEqual([
      [1, 1],
      [3, 2],
    ]);
    const moved = after(photo, moveKeys(photo, marks[1].keys, 0.5));
    expect(keyMoments(trackOf(moved, ids[0])).map(({ t }) => t)).toEqual([
      1, 3.5,
    ]);
    // Onto the first: that one goes under it.
    const over = after(photo, moveKeys(photo, marks[1].keys, -2));
    expect(trackOf(over, ids[0])?.keys?.x).toEqual([{ t: 1, value: 0.2 }]);
    const eased = after(photo, easeKeys(photo, marks[1].keys, 'hold'));
    expect(keyMoments(trackOf(eased, ids[0]))[1].ease).toBe('hold');
    const gone = after(photo, removeKeys(photo, marks[1].keys));
    expect(trackOf(gone, ids[0])?.keys).toEqual({ x: [{ t: 1, value: 0 }] });
  });

  it('come from what a layer is at a moment, the layer itself as it was', () => {
    const { photo, ids } = scene();
    const once = after(photo, keyAt(photo, ids[1], 2, { x: 0.1, scale: 80 }));
    const twice = after(once, keyAt(once, ids[1], 4, { x: 0.3 }));
    expect(trackOf(twice, ids[1])?.keys).toMatchObject({
      x: [
        { t: 2, value: 0.1 },
        { t: 4, value: 0.3 },
      ],
      scale: [{ t: 2, value: 80 }],
    });
    expect(twice.steps.filter((step) => step.toolId === 'layer:shape')).toEqual(
      photo.steps.filter((step) => step.toolId === 'layer:shape'),
    );
  });
});

describe('a place keyed one way first', () => {
  it('stays where it was at the keys it has, the other way too', () => {
    const { photo, ids } = scene();
    const across = after(
      photo,
      setTrack(photo, ids[1], {
        keys: {
          x: [
            { t: 0, value: -0.1 },
            { t: 1, value: 0 },
          ],
        },
      }),
    );
    const down = after(across, keyAt(across, ids[1], 3, { x: 0, y: 0.2 }));
    expect(trackOf(down, ids[1])?.keys?.y).toMatchObject([
      { t: 0, value: 0 },
      { t: 1, value: 0 },
      { t: 3, value: 0.2 },
    ]);
  });
});

describe('ready-made movements', () => {
  it.each(ENTRIES)(
    'comes in by %s to where it is, and goes the same way',
    (entry) => {
      const { photo, ids } = scene();
      const moved = after(
        photo,
        animateLayers(photo, [ids[1]], {
          enter: entry,
          exit: entry,
          seconds: 0.5,
        }),
      );
      expect(trackOf(moved, ids[1])).toMatchObject({
        fadeIn: 0.5,
        fadeOut: 0.5,
      });
      const at = (t: number) =>
        timelineDocument(moved, t).steps.find(
          (step) => step.groupId === ids[1] && step.toolId === 'layer:shape',
        )?.values.placement;
      const rest = photo.steps.find(
        (step) => step.groupId === ids[1] && step.toolId === 'layer:shape',
      )?.values.placement;
      for (const t of [0.5, 5, 9.5]) expect(at(t)).toEqual(rest);
      if (entry !== 'fade') {
        expect(at(0.05)).not.toEqual(rest);
        expect(at(9.95)).not.toEqual(rest);
      }
    },
  );

  it.each(STAYS)('stays with %s between its way in and out', (stay) => {
    const { photo, ids } = scene();
    const moved = after(
      photo,
      animateLayers(photo, [ids[1]], {
        enter: 'pop',
        stay,
        exit: 'grow',
        seconds: 1,
      }),
    );
    const { keys } = trackOf(moved, ids[1]) ?? {};
    const times = Object.values(keys ?? {}).flatMap((list) =>
      list.map(({ t }) => t),
    );
    expect(Math.min(...times)).toBe(0);
    expect(Math.max(...times)).toBe(10);
    // No jump where one ends and the other begins.
    for (const list of Object.values(keys ?? {})) {
      expect(new Set(list.map(({ t }) => t)).size).toBe(list.length);
    }
    // Another way in leaves the rest.
    const again = after(
      moved,
      animateLayers(moved, [ids[1]], { enter: 'fade' }),
    );
    expect(trackOf(again, ids[1])?.fadeOut).toBe(1);
  });

  it('starts each of several after the one before, all as fast', () => {
    const { photo, ids } = scene();
    const moved = after(
      photo,
      animateLayers(photo, ids, { enter: 'rise', seconds: 0.5, apart: 0.2 }),
    );
    expect(clipSpan(moved, ids[0]).start).toBe(1);
    expect(clipSpan(moved, ids[1]).start).toBe(0.2);
    expect(ids.map((id) => trackOf(moved, id)?.fadeIn)).toEqual([0.5, 0.5]);
  });
});
