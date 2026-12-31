import {
  FULL_RECT,
  fitAspect,
  parseAspect,
  pixelRect,
} from '../../core/place/geometry';
import type { Size } from '../../core/types';
import { type PropsOf, prop } from '../../schema';
import { defineLayer } from '../define';
import { ASPECT_OPTIONS } from '../options';

const props = {
  area: prop.rect({ label: 'Area', default: FULL_RECT }),
  aspect: prop.select({
    label: 'Aspect ratio',
    hint: 'Any ratio written as width:height works, e.g. 1080:566.',
    default: 'free',
    options: ASPECT_OPTIONS,
    custom: true,
  }),
};

/** The whole pixels of `input` a crop keeps: its area, shrunk to its ratio. */
export function cropRect(input: Size, values: PropsOf<typeof props>) {
  return pixelRect(
    fitAspect(values.area, parseAspect(values.aspect), input),
    input,
  );
}

export const crop = defineLayer({
  kind: 'crop',
  label: 'Crop',
  description:
    'Keeps an area of the image. A fixed ratio shrinks the area to fit.',
  role: 'geometry',
  props,
  size: (input, values): Size | null => {
    const { width, height } = cropRect(input, values);
    return { width, height };
  },
  handles: { type: 'rect', prop: 'area', aspect: 'aspect' },
});
