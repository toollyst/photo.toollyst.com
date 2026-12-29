import type { Merged } from '@photo/doc';

import { photoOrigin } from '../../../entities/photo';
import { useWorksStore } from '../../../entities/work';

/** What a photo was merged of, open or kept; null when it wasn't. */
export function mergedOf(id: string): Merged | null {
  const origin = photoOrigin(id);
  if (origin) return origin.kind === 'made' ? origin.merged : null;
  const source = useWorksStore
    .getState()
    .works?.find((work) => work.id === id)?.source;
  return source?.kind === 'made' ? source.merged : null;
}
