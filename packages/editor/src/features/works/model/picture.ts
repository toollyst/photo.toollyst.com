import { renderEngine } from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';
import {
  loadWorks,
  readWorkThumb,
  useWorksStore,
} from '../../../entities/work';
import { photoSources } from '../../../shared/platform';
import type { LibraryPhoto } from './library';

/**
 * A library photo as taken, to look at (faces, focus) with its long side
 * at most `side`: an open one's photo, a kept work's file read again
 * (never asking the person), else its thumbnail.
 */
export async function pictureOf(
  item: LibraryPhoto,
  side: number,
): Promise<ImageBitmap | null> {
  if (usePhotoStore.getState().photos[item.id]) {
    return renderEngine.frame(item.id, 'source', { maxSide: side });
  }
  const works = useWorksStore.getState().works ?? (await loadWorks());
  const source = works.find((work) => work.id === item.id)?.source;
  if (source?.kind === 'file' && source.ref) {
    const found = await photoSources()
      .open(source.ref)
      .catch(() => null);
    if (found instanceof File) {
      const scale = Math.min(1, side / Math.max(item.width, item.height, 1));
      const picture = await createImageBitmap(found, {
        resizeWidth: Math.max(1, Math.round(item.width * scale)),
        resizeHeight: Math.max(1, Math.round(item.height * scale)),
        resizeQuality: 'high',
      }).catch(() => null);
      if (picture) return picture;
    }
  }
  const thumb = await readWorkThumb(item.id);
  return thumb ? createImageBitmap(thumb) : null;
}
