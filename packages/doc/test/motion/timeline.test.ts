import { describe, expect, it } from 'vitest';

import {
  addMotion,
  addTransition,
  audioMix,
  momentKey,
  placeAudio,
  placeVideo,
  setClipSpeed,
  setKey,
  setTimeline,
  setTrack,
  timelineDocument,
  timelineOf,
  timelinePlan,
  videoMoments,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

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

describe('video clips', () => {
  const VIDEO = { width: 160, height: 90, duration: 2 };
  const FRAME = { width: 320, height: 320 };

  function placed() {
    const edit = placeVideo(
      EMPTY,
      {
        videoId: 'clip-a',
        stillId: 'still-a',
        video: VIDEO,
        frame: FRAME,
        name: 'Clip',
      },
      [],
    );
    const photo = after(EMPTY, edit);
    return { photo, stepId: edit?.result as string };
  }

  it('fits a clip in the canvas, on its own layer, its track as long as it', () => {
    const { photo, stepId } = placed();
    const step = photo.steps.find((each) => each.id === stepId);
    expect(step?.toolId).toBe('layer:video');
    expect(step?.values).toMatchObject({
      video: 'clip-a',
      asset: 'still-a',
      inPoint: 0,
      length: 2,
      placement: { x: 0, width: 1, height: 0.5625 },
    });
    const layer = step?.groupId as string;
    expect(photo.groups[layer].name).toBe('Clip');
    expect(timelineOf(photo)?.timeline).toMatchObject({
      duration: 2,
      tracks: [{ id: layer, end: 2 }],
    });
  });

  it('puts the next clip after the last', () => {
    const { photo } = placed();
    const edit = placeVideo(
      photo,
      {
        videoId: 'clip-b',
        stillId: 'still-b',
        video: { ...VIDEO, duration: 3 },
        frame: FRAME,
        name: 'Second',
      },
      [],
    );
    const two = after(photo, edit);
    const layer = two.steps.find((step) => step.id === edit?.result)
      ?.groupId as string;
    expect(timelineOf(two)?.timeline.duration).toBe(5);
    expect(timelineOf(two)?.timeline.tracks.at(-1)).toEqual({
      id: layer,
      start: 2,
      end: 5,
    });
  });

  it('says which frame each clip shows at a moment, and shows it', () => {
    const { photo, stepId } = placed();
    const trimmed = after(
      photo,
      setTrack(
        photo,
        photo.steps.find((s) => s.id === stepId)?.groupId as string,
        {
          start: 1,
          end: 4,
        },
      ),
    );
    const longer = after(trimmed, setTimeline(trimmed, { duration: 5 }));
    const withIn = {
      ...longer,
      steps: longer.steps.map((step) =>
        step.id === stepId
          ? { ...step, values: { ...step.values, inPoint: 0.5 } }
          : step,
      ),
    };
    expect(videoMoments(withIn, 0.5)).toEqual([]);
    expect(videoMoments(withIn, 1.25)).toEqual([
      { stepId, video: 'clip-a', seconds: 0.75 },
    ]);
    // Past the video's end, its last frame.
    expect(videoMoments(withIn, 3.5)[0].seconds).toBe(1.999);
    expect(momentKey(withIn, 1.25)).not.toBe(momentKey(withIn, 1.5));
    const shown = timelineDocument(
      withIn,
      1.25,
      undefined,
      new Map([[stepId, 'frame-1']]),
    );
    expect(shown.steps.find((s) => s.id === stepId)?.values.asset).toBe(
      'frame-1',
    );
  });
});

describe('audio on the video timeline', () => {
  const VIDEO = { width: 320, height: 180, duration: 2 };
  const FRAME = { width: 320, height: 320 };

  function withClip() {
    const edit = placeVideo(
      EMPTY,
      {
        videoId: 'clip-a',
        stillId: 'still-a',
        video: VIDEO,
        frame: FRAME,
        name: 'Clip',
      },
      [],
    );
    return { photo: after(EMPTY, edit), stepId: edit?.result as string };
  }

  it('mixes a video clip’s own sound while its clip is on', () => {
    const { photo, stepId } = withClip();
    expect(audioMix(photo)).toEqual([
      {
        stepId,
        asset: 'clip-a',
        at: 0,
        from: 0,
        length: 2,
        rate: 1,
        keepsPitch: true,
        volume: 1,
        fadeIn: 0,
        fadeOut: 0,
        end: 2,
      },
    ]);
    // Silent at volume 0, and when its layer is hidden.
    const silent = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === stepId
          ? { ...step, values: { ...step.values, volume: 0 } }
          : step,
      ),
    };
    expect(audioMix(silent)).toEqual([]);
    const layer = photo.steps.find((s) => s.id === stepId)?.groupId as string;
    const hidden = {
      ...photo,
      groups: {
        ...photo.groups,
        [layer]: { ...photo.groups[layer], enabled: false },
      },
    };
    expect(audioMix(hidden)).toEqual([]);
  });

  it('puts a sound on, after the last, and the timeline keeps its length', () => {
    const { photo } = withClip();
    const edit = placeAudio(
      photo,
      { audioId: 'song', duration: 3.5, name: 'Song' },
      [],
    );
    const once = after(photo, edit);
    const step = once.steps.find((each) => each.id === edit?.result);
    expect(step?.toolId).toBe('layer:audio');
    expect(step?.values).toMatchObject({
      audio: 'song',
      inPoint: 0,
      length: 3.5,
      volume: 100,
    });
    // The video stays two seconds: the song is cut at its end.
    expect(timelineOf(once)?.timeline.duration).toBe(2);
    expect(audioMix(once).at(-1)).toMatchObject({
      asset: 'song',
      at: 0,
      length: 2,
      end: 2,
    });
    const second = placeAudio(
      once,
      { audioId: 'more', duration: 1, name: 'More' },
      [],
    );
    const twice = after(once, second);
    expect(
      timelineOf(twice)?.timeline.tracks.find((t) => t.id === second?.result),
    ).toMatchObject({ start: 2, end: 3 });
    // Starting at the video's end, it is never heard.
    expect(audioMix(twice).map((piece) => piece.asset)).toEqual([
      'clip-a',
      'song',
    ]);
  });

  it('makes a timeline as long as the sound when there is none', () => {
    const edit = placeAudio(
      EMPTY,
      { audioId: 'song', duration: 4, name: 'Song' },
      [],
    );
    const photo = after(EMPTY, edit);
    expect(timelineOf(photo)?.timeline.duration).toBe(4);
    const trimmed = after(
      photo,
      setTrack(photo, edit?.result as string, {
        start: 1,
        fadeIn: 0.5,
        fadeOut: 1,
      }),
    );
    expect(audioMix(trimmed)).toEqual([
      {
        stepId: edit?.result,
        asset: 'song',
        at: 1,
        from: 0,
        length: 3,
        rate: 1,
        keepsPitch: true,
        volume: 1,
        fadeIn: 0.5,
        fadeOut: 1,
        end: 4,
      },
    ]);
    expect(
      placeAudio(EMPTY, { audioId: '', duration: 1, name: 'x' }, []),
    ).toBeNull();
  });
});

describe('clip speed', () => {
  it('plays the clip faster, its track and the timeline as long as it plays', () => {
    const edit = placeVideo(
      EMPTY,
      {
        videoId: 'clip-a',
        stillId: 'still-a',
        video: { width: 320, height: 180, duration: 4 },
        frame: { width: 320, height: 320 },
        name: 'Clip',
      },
      [],
    );
    const photo = after(EMPTY, edit);
    const stepId = edit?.result as string;
    const layer = photo.steps.find((s) => s.id === stepId)?.groupId as string;
    // By the layer it is on, as by the video layer.
    const fast = after(photo, setClipSpeed(photo, layer, 200));
    expect(fast.steps.find((s) => s.id === stepId)?.values.speed).toBe(200);
    expect(timelineOf(fast)?.timeline).toMatchObject({
      duration: 2,
      tracks: [{ id: layer, end: 2 }],
    });
    expect(videoMoments(fast, 1)[0].seconds).toBe(2);
    expect(audioMix(fast)[0]).toMatchObject({ rate: 2, length: 2, from: 0 });
    // Out of range, kept in it; the same speed is no change.
    const slow = after(fast, setClipSpeed(fast, stepId, 10));
    expect(slow.steps.find((s) => s.id === stepId)?.values.speed).toBe(25);
    expect(timelineOf(slow)?.timeline.duration).toBe(16);
    expect(setClipSpeed(slow, stepId, 25)).toBeNull();
    expect(setClipSpeed(slow, 'nothing', 50)).toBeNull();
  });
});

describe('transitions', () => {
  /** Two shapes on their own layers, one clip after the other: 0–2, 2–4. */
  function twoClips() {
    const a = layered(EMPTY, 'layer:shape', { values: { fill: '#ff0000' } });
    const b = layered(a.photo, 'layer:shape', { values: { fill: '#0000ff' } });
    const layerOf = (photo: typeof b.photo, id: string) =>
      photo.steps.find((step) => step.id === id)?.groupId as string;
    const first = layerOf(b.photo, a.id);
    const second = layerOf(b.photo, b.id);
    let photo = after(b.photo, setTrack(b.photo, first, { end: 2 }));
    photo = after(photo, setTrack(photo, second, { start: 2, end: 4 }));
    photo = after(photo, setTimeline(photo, { duration: 4 }));
    return { photo, first, second };
  }

  it('fades a clip with black: covered by black as it fades, never see-through', () => {
    const { photo, first } = twoClips();
    const edit = addTransition(photo, first, {
      kind: 'fade-black',
      at: 'end',
      seconds: 1,
    });
    expect(edit?.label).toBe('Add transition');
    const faded = after(photo, edit);
    expect(
      timelineOf(faded)?.timeline.tracks.find((t) => t.id === first),
    ).toMatchObject({ end: 2, fadeOut: 1, fadeOutColor: '#000000' });
    const board = (t: number) =>
      timelineDocument(faded, t).steps.find(
        (step) => step.groupId === first && step.toolId === 'layer:board',
      )?.values;
    expect(board(1.5)).toMatchObject({
      opacity: 100,
      styleOverlay: true,
      styleOverlayColor: '#000000',
      styleOverlayOpacity: 50,
    });
    expect(board(0.5)?.styleOverlay).not.toBe(true);
    // A shape alone on its layer, tracked itself, is covered the same way.
    const a = layered(EMPTY, 'layer:shape', { values: { fill: '#ff0000' } });
    const alone = after(
      a.photo,
      addTransition(a.photo, a.id, {
        kind: 'fade-white',
        at: 'start',
        seconds: 2,
      }),
    );
    const own = timelineDocument(alone, 0.5).steps;
    expect(
      own.find((step) => step.toolId === 'layer:board')?.values,
    ).toMatchObject({ styleOverlayColor: '#ffffff', styleOverlayOpacity: 75 });
    expect(own.find((step) => step.id === a.id)?.values.opacity).toBe(100);
    // A plain fade goes back to what is under it.
    const plain = after(
      faded,
      addTransition(faded, first, { kind: 'fade', at: 'end', seconds: 1 }),
    );
    expect(board(1.5)?.styleOverlay).toBe(true);
    expect(
      timelineDocument(plain, 1.5).steps.find(
        (step) => step.groupId === first && step.toolId === 'layer:board',
      )?.values,
    ).toMatchObject({ opacity: 50 });
  });

  it('cross fades two clips: they overlap about the cut, the upper fades across', () => {
    const { photo, first, second } = twoClips();
    const crossed = after(
      photo,
      addTransition(photo, second, {
        kind: 'cross-fade',
        at: 'start',
        seconds: 1,
      }),
    );
    const tracks = timelineOf(crossed)?.timeline.tracks ?? [];
    expect(tracks.find((t) => t.id === first)).toEqual({
      id: first,
      end: 2.5,
    });
    expect(tracks.find((t) => t.id === second)).toEqual({
      id: second,
      start: 1.5,
      end: 4,
      fadeIn: 1,
    });
    // Nothing next to the first clip's start.
    expect(
      addTransition(crossed, first, {
        kind: 'cross-fade',
        at: 'start',
        seconds: 1,
      }),
    ).toBeNull();
  });
});
