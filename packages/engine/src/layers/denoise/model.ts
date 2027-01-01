import type { PixelModel } from '../../render/models/redraw/pixel-model';

/**
 * The denoise item's model (SCUNet, see the catalog): noise is per pixel,
 * so it sees the pixels it is given, never a copy scaled to its liking. On
 * WebGPU tiles of 512 (it steps by 64) take about a quarter less time than
 * 256 for the whole picture.
 */
export const DENOISER: PixelModel = {
  item: 'denoise',
  tile: 512,
  overlap: 32,
  loading: 'Loading the noise reduction model…',
  doing: 'Reducing noise…',
  missing:
    'Couldn’t load the noise reduction model. Check your connection and try again.',
};
