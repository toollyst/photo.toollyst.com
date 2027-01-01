import { photoOrigin } from '../../../entities/photo';
import { type Smaller, smallCopySaid } from '../../../shared/lib/smaller';

/** Said of a file made while its photo's own is away, from the small copy of it; undefined when it is here. */
export function standInSaid(photoId: string): Smaller | undefined {
  const origin = photoOrigin(photoId);
  return origin?.kind === 'file' && origin.small
    ? smallCopySaid(origin.small)
    : undefined;
}
