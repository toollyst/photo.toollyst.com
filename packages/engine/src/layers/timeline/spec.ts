import { MAX_DURATION } from '../../core/timeline';
import { prop } from '../../schema';
import { defineLayer } from '../define';

export const timeline = defineLayer({
  kind: 'timeline',
  label: 'Video timeline',
  description:
    'A video, as Photoshop’s video timeline: each layer a clip that starts, ends, fades and moves, scales, turns or fades by its keyframes, the whole picture panned and zoomed; saved as an MP4 or an animated GIF. The pixels pass through.',
  role: 'output',
  props: {
    tracks: prop.tracks({
      label: 'Tracks',
      hint: 'Each layer’s clip and keyframes, and the view’s pan and zoom.',
      default: [],
    }),
    duration: prop.number({
      label: 'Duration',
      default: 5,
      min: 0.1,
      max: MAX_DURATION,
      step: 0.001,
      unit: 's',
    }),
    fps: prop.select({
      label: 'Frame rate',
      default: '30',
      options: [
        { value: '12', label: '12 fps' },
        { value: '15', label: '15 fps' },
        { value: '24', label: '24 fps' },
        { value: '25', label: '25 fps' },
        { value: '30', label: '30 fps' },
        { value: '60', label: '60 fps' },
      ],
    }),
    fadeColor: prop.color({
      label: 'Fade color',
      hint: 'What the view fades from and to.',
      default: '#000000',
    }),
    size: prop.select({
      label: 'Size',
      hint: 'The video’s height; its width keeps the picture’s shape.',
      default: 'document',
      options: [
        { value: 'document', label: 'Document size' },
        { value: '2160', label: '2160p' },
        { value: '1080', label: '1080p' },
        { value: '720', label: '720p' },
        { value: '480', label: '480p' },
      ],
    }),
    format: prop.select({
      label: 'Format',
      default: 'mp4',
      options: [
        { value: 'mp4', label: 'MP4' },
        { value: 'gif', label: 'GIF' },
      ],
    }),
    quality: prop.number({
      label: 'Quality',
      default: 80,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => values.format !== 'gif',
    }),
  },
});
