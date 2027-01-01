import type { PixelModel } from '../../render/models/redraw/pixel-model';
import type { Shake } from './spec';

/**
 * The deblur item's model (NAFNet taught on GoPro's shaken frames, see the
 * catalog). It looks as far as 384 px round each pixel, so its tiles can't
 * be smaller, and they share what a shake of its reach smears across.
 */
export const DEBLURRER: PixelModel = {
  item: 'deblur',
  tile: 512,
  overlap: 64,
  loading: 'Loading the shake reduction model…',
  doing: 'Reducing shake…',
  missing:
    'Couldn’t load the shake reduction model. Check your connection and try again.',
};

/**
 * How many times smaller the model sees the photo for each: it was taught
 * on smears up to some 30 px. Measured (docs/build/items/N-30.md): a broad
 * shake comes out best a quarter and then half as large, and the full size
 * after those only makes up detail.
 */
const PASSES: Readonly<Record<Shake, readonly number[]>> = {
  small: [1],
  medium: [2],
  large: [4, 2],
};

/** The passes on a copy of the photo `scale` as large, where the same shake is as much smaller. */
export const passesFor = (shake: Shake, scale: number): number[] => [
  ...new Set(
    PASSES[shake].map(
      (times) => 2 ** Math.max(0, Math.round(Math.log2(times * scale))),
    ),
  ),
];
