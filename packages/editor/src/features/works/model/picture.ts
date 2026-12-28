import { renderEngine } from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';
import {
  loadWorks,
  readWorkThumb,
  useWorksStore,
} from '../../../entities/work';
import { isRaw } from '../../../shared/lib/image';
import { photoSources } from '../../../shared/platform';
import type { LibraryPhoto } from './library';

/**
 * A library photo as taken, to look at (faces, focus) with its long side
 * at most `side`: an open one's photo, a kept work's file read again
 * (never asking the person; a camera RAW by the picture its camera put in
 * it), else its thumbnail.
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
  if (source?.kind === 'file' && source.ref && !source.project) {
    const found = await photoSources()
      .open(source.ref)
      .catch(() => null);
    if (found instanceof File) {
      const look = await renderEngine
        .picture(found, { box: { width: side, height: side } }, isRaw(found))
        .catch(() => null);
      if (look) return look.picture;
    }
  }
  const thumb = await readWorkThumb(item.id);
  return thumb ? createImageBitmap(thumb) : null;
}
