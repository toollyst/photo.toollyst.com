import type { Size } from '../../core/types';
import { type PropsOf, prop } from '../../schema';
import { defineLayer } from '../define';

export const upscale = defineLayer({
  kind: 'upscale',
  label: 'Upscale',
  description:
    'Makes the image 2 or 4 times larger with an AI model that runs on the device, drawing real detail instead of blur.',
  role: 'geometry',
  heavy: true,
  props: {
    factor: prop.select({
      label: 'Scale',
      hint: '2× keeps the most natural texture. 4× for very small photos.',
      default: '2',
      options: [
        { value: '2', label: '2×' },
        { value: '4', label: '4×' },
      ],
    }),
  },
  size: (input, values): Size | null => {
    const factor = upscaleFactor(values);
    return { width: input.width * factor, height: input.height * factor };
  },
});

export type UpscaleProps = PropsOf<typeof upscale.props>;

/** How many times larger the image becomes. */
export const upscaleFactor = (props: UpscaleProps): 2 | 4 =>
  props.factor === '4' ? 4 : 2;
