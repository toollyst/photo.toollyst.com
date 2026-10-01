import { sizeLimit } from '../compress-to-size/variant';

export const compressTo50kb = sizeLimit(
  50,
  'Get a photo under 50 KB for an application form or profile upload, at the best quality that fits.',
);
