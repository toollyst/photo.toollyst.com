import { prop } from '../../schema';
import { defineLayer } from '../define';

const fromPhoto = (values: Record<string, unknown>) =>
  values.source === 'photo';

export const applyImage = defineLayer({
  kind: 'apply-image',
  label: 'Apply image',
  description:
    'Blends a channel of this picture, or of another open photo, onto it, as Photoshop’s Apply Image does: the blue channel multiplied in to darken a sky, another photo’s gray as a texture. Its blend mode and opacity say how.',
  role: 'pixel',
  blendDefault: 'multiply',
  props: {
    source: prop.select({
      label: 'Source',
      default: 'below',
      options: [
        { value: 'below', label: 'This picture' },
        { value: 'photo', label: 'Another photo' },
      ],
    }),
    photos: prop.photos({
      label: 'Photo',
      hint: 'The open photo to take the channel from, stretched to this one.',
      default: [],
      max: 1,
      selfFirst: false,
      visible: fromPhoto,
    }),
    channel: prop.select({
      label: 'Channel',
      default: 'rgb',
      options: [
        { value: 'rgb', label: 'RGB' },
        { value: 'red', label: 'Red' },
        { value: 'green', label: 'Green' },
        { value: 'blue', label: 'Blue' },
        { value: 'gray', label: 'Gray' },
        { value: 'alpha', label: 'Transparency' },
      ],
    }),
    invert: prop.boolean({ label: 'Invert', default: false }),
  },
});
