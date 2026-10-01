import { FULL_RECT } from '../../core/geometry';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { ASPECT_OPTIONS } from '../options';

export const crop = defineLayer({
  kind: 'crop',
  label: 'Crop',
  description:
    'Keeps an area of the image. A fixed ratio shrinks the area to fit.',
  role: 'geometry',
  props: {
    area: prop.rect({ label: 'Area', default: FULL_RECT }),
    aspect: prop.select({
      label: 'Aspect ratio',
      hint: 'Any ratio written as width:height works, e.g. 1080:566.',
      default: 'free',
      options: ASPECT_OPTIONS,
      custom: true,
    }),
  },
  handles: { type: 'rect', prop: 'area', aspect: 'aspect' },
});
