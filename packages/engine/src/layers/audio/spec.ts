import { prop } from '../../schema';
import { defineLayer } from '../define';
import { MAX_VIDEO_LENGTH } from '../video/spec';

/**
 * A sound on the video timeline, as Photoshop's audio track: the audio file
 * (an asset, read by the window, never drawn) from its in point, as loud as
 * its volume; its track says when it starts, ends and fades. Like the
 * timeline, it is about the video saved, so the picture passes through.
 */
export const audio = defineLayer({
  kind: 'audio',
  label: 'Audio',
  description:
    'A sound on the video timeline, as Photoshop’s audio track: it plays from its in point while its clip is on, as loud as its volume, fading as its clip fades. The picture passes through.',
  role: 'output',
  props: {
    audio: prop.asset({ label: 'Audio', default: '' }),
    inPoint: prop.number({
      label: 'In point',
      hint: 'Where in the sound the clip starts.',
      default: 0,
      min: 0,
      max: MAX_VIDEO_LENGTH,
      step: 0.001,
      unit: 's',
    }),
    length: prop.number({
      label: 'Sound length',
      hint: 'How long the whole sound is.',
      default: 0,
      min: 0,
      max: MAX_VIDEO_LENGTH,
      step: 0.001,
      unit: 's',
    }),
    speed: prop.number({
      label: 'Speed',
      hint: 'How fast it plays: 200 is twice as fast, 50 half.',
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
      default: 100,
      min: 0,
      max: 200,
      step: 1,
      unit: '%',
    }),
  },
});
