import { sizeLimit } from '../compress-to-size/variant';

export const compressTo20kb = sizeLimit(
  20,
  'Get a photo, signature or small ID picture under 20 KB for an online form. Quality and, if needed, pixel size are reduced for you.',
);
