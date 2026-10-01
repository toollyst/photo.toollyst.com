import { sizeLimit } from '../compress-to-size/variant';

export const compressTo500kb = sizeLimit(
  500,
  'Get a photo under 500 KB for email, marketplaces or websites, usually without shrinking its pixel size.',
);
