import { sizeLimit } from '../compress-to-size/variant';

export const compressTo100kb = sizeLimit(
  100,
  'Get a photo under 100 KB, the most common upload limit on forms, at the best quality that fits.',
);
