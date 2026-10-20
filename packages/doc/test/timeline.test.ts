import { describe, expect, it } from 'vitest';

import {
  addMotion,
  momentKey,
  setKey,
  setTimeline,
  setTrack,
  timelineDocument,
  timelineOf,
  timelinePlan,
} from '../src';
import { after, EMPTY, layered } from './fixtures';

/** A photo with a shape on a layer: its document, the shape's step and its layer. */
function scene() {
  const shape = layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.1, y: 0.1, width: 0.2, height: 0.2, rotation: 0 },
    },
  });
  const step = shape.photo.steps.find((each) => each.id === shape.id);
  return { photo: shape.photo, id: shape.id, layer: step?.groupId as string };
}

const boxOf = (photo: ReturnType<typeof scene>['photo'], id: string) =>
  photo.steps.find((each) => each.id === id)?.values.placement as {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
  };

describe('video timeline', () => {
  it('is made with its first track, after the export settings, and taken away', () => {
    const { photo, id } = scene();
    expect(timelineOf(photo)).toBeNull();
    const made = after(photo, setTrack(photo, id, { start: 1, end: 3 }));
    const found = timelineOf(made);
    expect(found?.timeline).toMatchObject({
      tracks: [{ id, start: 1, end: 3 }],
      duration: 5,
      fps: 30,
      height: null,
      format: 'mp4',
    });
    expect(made.steps.at(-1)?.toolId).toBe('layer:timeline');
    const set = after(
      made,
      setTimeline(made, { duration: 8, fps: 24, height: 720, format: 'gif' }),
    );
    expect(timelineOf(set)?.timeline).toMatchObject({
      duration: 8,
      fps: 24,
      height: 720,
      format: 'gif',
    });
    const gone = after(set, setTimeline(set, null));
    expect(timelineOf(gone)).toBeNull();
  });

  it('only takes steps, layers and the view as tracks', () => {
    const { photo, id, layer } = scene();
    expect(setTrack(photo, 'nothing', { start: 1 })).toBeNull();
    expect(setTrack(photo, layer, { start: 1 })).not.toBeNull();
    expect(setTrack(photo, 'view', { fadeIn: 1 })).not.toBeNull();
    const made = after(photo, setTrack(photo, id, { start: 1 }));
    const cleared = after(made, setTrack(made, id, { start: null }));
    expect(timelineOf(cleared)?.timeline.tracks).toEqual([{ id }]);
    const gone = after(cleared, setTrack(cleared, id, null));
    expect(timelineOf(gone)?.timeline.tracks).toEqual([]);
  });

  it('hides a clip outside its time and fades it in', () => {
    const { photo, id, layer } = scene();
    const made = after(photo, setTrack(photo, layer, { start: 1, fadeIn: 1 }));
    const before = timelineDocument(made, 0.5);
    expect(before.groups[layer].enabled).toBe(false);
    const fading = timelineDocument(made, 1.5);
    expect(fading.groups[layer].enabled).toBe(true);
    const own = fading.steps.find(
      (step) => step.groupId === layer && step.toolId === 'layer:board',
    );
    expect(own?.values.opacity).toBe(50);
    // The shape itself is as it was.
    expect(boxOf(fading, id)).toEqual(boxOf(made, id));
    // The document itself is not changed.
    expect(made.groups[layer].enabled).toBe(true);
  });

  it('moves, scales and turns by keyframes about its own middle', () => {
    const { photo, id } = scene();
    const keyed = after(
      photo,
      setTrack(photo, id, {
        keys: {
          x: [
            { t: 0, value: 0 },
            { t: 2, value: 0.4 },
          ],
          scale: [{ t: 0, value: 200 }],
          rotation: [{ t: 0, value: 30 }],
        },
      }),
    );
    const box = boxOf(timelineDocument(keyed, 1), id);
    expect(box.width).toBeCloseTo(0.4);
    expect(box.x + box.width / 2).toBeCloseTo(0.2 + 0.2);
    expect(box.y + box.height / 2).toBeCloseTo(0.2);
    expect(box.rotation).toBeCloseTo(30);
  });

  it('keys a channel at a time, and takes a key away', () => {
    const { photo, id } = scene();
    const one = after(photo, setKey(photo, id, 'opacity', { t: 1, value: 20 }));
    const two = after(
      one,
      setKey(one, id, 'opacity', { t: 2, value: 80, ease: 'hold' }),
    );
    const replaced = after(
      two,
      setKey(two, id, 'opacity', { t: 1, value: 40 }),
    );
    expect(timelineOf(replaced)?.timeline.tracks[0].keys?.opacity).toEqual([
      { t: 1, value: 40 },
      { t: 2, value: 80, ease: 'hold' },
    ]);
    const shown = timelineDocument(replaced, 1.5);
    expect(shown.steps.find((each) => each.id === id)?.values.opacity).toBe(60);
    const less = after(
      replaced,
      setKey(replaced, id, 'opacity', { t: 2, value: null }),
    );
    expect(timelineOf(less)?.timeline.tracks[0].keys?.opacity).toEqual([
      { t: 1, value: 40 },
    ]);
    expect(setKey(less, id, 'opacity', { t: 3, value: null })).toBeNull();
  });

  it('puts a motion on a clip from its start to its end', () => {
    const { photo, id } = scene();
    const clip = after(photo, setTrack(photo, id, { start: 1, end: 4 }));
    const zoomed = after(clip, addMotion(clip, id, 'zoom-in'));
    expect(timelineOf(zoomed)?.timeline.tracks[0].keys).toEqual({
      scale: [
        { t: 1, value: 100, ease: 'smooth' },
        { t: 4, value: 120 },
      ],
    });
    // Another motion takes the place of the first.
    const panned = after(zoomed, addMotion(zoomed, 'view', 'pan-left', 10));
    const view = timelineOf(panned)?.timeline.tracks.find(
      (track) => track.id === 'view',
    );
    expect(view?.keys?.x?.map((key) => key.value)).toEqual([0.05, -0.05]);
    expect(view?.keys?.scale?.[0].value).toBe(120);
  });

  it('draws a moment whole, and knows still stretches', () => {
    const { photo, id } = scene();
    const clip = after(photo, setTrack(photo, id, { start: 2 }));
    expect(timelinePlan(clip, 1).under.length).toBeGreaterThan(0);
    expect(momentKey(clip, 0)).toBe(momentKey(clip, 1.5));
    expect(momentKey(clip, 1.5)).not.toBe(momentKey(clip, 2));
  });
});
