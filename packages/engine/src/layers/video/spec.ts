import { prop } from '../../schema';
import { defineLayer } from '../define';

/** A clip may be as long as ten hours. */
export const MAX_VIDEO_LENGTH = 36_000;

/**
 * A video clip, as Photoshop's video layer: the video file (an asset, read
 * by the window, never drawn by the worker) and the frame it shows now (an
 * asset of its pixels: the frame at its in point on the photo, the frame
 * of each moment when the video timeline is rendered), in a box; its own
 * sound plays in the video as loud as its volume.
 */
export const video = defineLayer({
  kind: 'video',
  label: 'Video',
  description:
    'A video clip, as Photoshop’s video layer: on the video timeline it plays from its in point at its speed; on the photo it shows that frame. Move, resize or turn it like an image.',
  role: 'pixel',
  picture: true,
  overlay: true,
  handles: { type: 'transform', prop: 'placement' },
  props: {
    video: prop.asset({ label: 'Video', default: '' }),
    asset: prop.asset({ label: 'Frame', default: '' }),
    inPoint: prop.number({
      label: 'In point',
      hint: 'Where in the video the clip starts.',
      default: 0,
      min: 0,
      max: MAX_VIDEO_LENGTH,
      step: 0.001,
      unit: 's',
    }),
    length: prop.number({
      label: 'Video length',
      hint: 'How long the whole video is.',
      default: 0,
      min: 0,
      max: MAX_VIDEO_LENGTH,
      step: 0.001,
      unit: 's',
    }),
    speed: prop.number({
      label: 'Speed',
      hint: 'How fast the clip plays: 200 is twice as fast, 50 half.',
      default: 100,
      min: 25,
      max: 400,
      step: 1,
      unit: '%',
    }),
    keepsPitch: prop.boolean({
      label: 'Keep the pitch',
      hint: 'Faster or slower, voices stay as high as they were.',
      default: true,
    }),
    volume: prop.number({
      label: 'Volume',
      hint: 'How loud its own sound plays in the video; 0 is silent.',
      default: 100,
      min: 0,
      max: 200,
      step: 1,
      unit: '%',
    }),
    placement: prop.transform({
      label: 'Placement',
      hint: 'Drag it on the photo. The corners resize it, the round handle turns it.',
      default: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    }),
  },
});
