import { setGrid, setMeasure } from '@photo/doc';
import {
  type KeyCommand,
  msg,
  setStageAids,
  usePhotoStore,
  useStageAids,
} from '@photo/editor';
import { DEFAULT_PPI, toPixels, type Unit } from '@photo/engine';

/** What is shown to line up by, on and off. */
export const STAGE_AID_KEYS = {
  rulers: { id: 'view.rulers', what: msg('Rulers'), keys: ['shift+r'] },
  guides: { id: 'view.guides', what: msg('Guides'), keys: ['mod+;'] },
  grid: { id: 'view.grid', what: msg('Grid'), keys: ["mod+'"] },
  snap: { id: 'view.snap', what: msg('Snapping'), keys: ['shift+mod+;'] },
} as const satisfies Record<string, KeyCommand>;

/** A grid no one has set yet, in the document's unit: wide enough to see on most photos. */
const FIRST: Record<Unit, number> = {
  px: 100,
  in: 1,
  cm: 1,
  mm: 10,
  pt: 72,
  pc: 6,
  '%': 10,
};

export const firstGrid = (
  unit: Unit = 'px',
  ppi = DEFAULT_PPI,
  side = 1000,
) => ({
  every: toPixels(FIRST[unit], unit, ppi, side) ?? 100,
  subdivisions: 4,
});

/** Shows the grid, as it was last or a first one, or hides it. */
export function showGrid(photoId: string, visible: boolean) {
  usePhotoStore.getState().edit(photoId, (photo) => {
    const { grid, units, ppi } = photo.layout ?? {};
    return setGrid(photo, { ...(grid ?? firstGrid(units, ppi)), visible });
  });
}

const FLIP: Record<
  (typeof STAGE_AID_KEYS)[keyof typeof STAGE_AID_KEYS]['id'],
  (photoId: string) => void
> = {
  'view.rulers': () =>
    setStageAids({ rulers: !useStageAids.getState().rulers }),
  'view.guides': () =>
    setStageAids({ guides: !useStageAids.getState().guides }),
  'view.grid': (photoId) => {
    const photo = usePhotoStore.getState().photos[photoId];
    showGrid(photoId, !photo?.layout?.grid?.visible);
  },
  'view.snap': (photoId) => {
    usePhotoStore
      .getState()
      .edit(photoId, (photo) =>
        setMeasure(photo, { snap: photo.layout?.snap === false }),
      );
  },
};

/** Does what a key of these asks; false when it is another's. */
export function flipStageAid(photoId: string, command: string | null) {
  const flip = FLIP[command as keyof typeof FLIP];
  flip?.(photoId);
  return !!flip;
}
