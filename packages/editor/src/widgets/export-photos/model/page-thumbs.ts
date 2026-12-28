import { renderEngine } from '@photo/engine';
import { usePhotoStore } from '../../../entities/photo';
import { readWorkThumb } from '../../../entities/work';
import type { PhotoGiver } from '../../../features/print-photos';
import { targetOf } from './targets';

let thumbs = 0;

/** A photo by the small picture kept with its work, there at once; by its file where it has none, or is open and may have changed. */
export const thumbOf: PhotoGiver = async (id) => {
  const thumb = usePhotoStore.getState().photos[id]
    ? null
    : await readWorkThumb(id).catch(() => null);
  if (!thumb?.size) return targetOf(id).then(giving);
  const key = `thumb:${++thumbs}`;
  void renderEngine.open(key, thumb);
  return {
    finished: {
      id,
      name: '',
      key,
      document: { steps: [], groups: {} },
      source: thumb,
    },
    close: () => renderEngine.close(key),
  };
};

const giving = ({ finished, close }: Awaited<ReturnType<typeof targetOf>>) => ({
  finished,
  close,
});
