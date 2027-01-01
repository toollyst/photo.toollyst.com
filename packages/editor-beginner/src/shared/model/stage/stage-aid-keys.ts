import { setGrid, setMeasure } from '@photo/doc';
import {
  isTurned,
  type KeyCommand,
  msg,
  openFocus,
  setStageAids,
  UPRIGHT,
  uprightStage,
  usePhotoStore,
  useStageAids,
  viewOf,
} from '@photo/editor';
import { DEFAULT_PPI, toPixels, type Unit } from '@photo/engine';

import { say } from '../../lib/say';

/** What is shown over the photo, on and off: to line up by, and where it was focused. */
export const STAGE_AID_KEYS = {
  rulers: { id: 'view.rulers', what: msg('Rulers'), keys: ['shift+r'] },
  guides: { id: 'view.guides', what: msg('Guides'), keys: ['mod+;'] },
  grid: { id: 'view.grid', what: msg('Grid'), keys: ["mod+'"] },
  snap: { id: 'view.snap', what: msg('Snapping'), keys: ['shift+mod+;'] },
  focus: {
    id: 'view.focus',
    what: msg('Show where it was focused'),
    keys: [],
  },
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
  'view.rulers': (photoId) => {
    const rulers = !useStageAids.getState().rulers;
    setStageAids({ rulers });
    // They have no level edge to lie along then.
    if (!isTurned({ ...UPRIGHT, ...viewOf(photoId) })) return;
    say(
      rulers
        ? msg('Rulers show once the view is upright')
        : msg('Rulers are hidden'),
      undefined,
      rulers
        ? {
            name: msg('Stand the view upright'),
            run: () => uprightStage(photoId),
          }
        : undefined,
    );
  },
  'view.guides': (photoId) => {
    const guides = !useStageAids.getState().guides;
    setStageAids({ guides });
    // With none on the photo yet, nothing is seen to come or go.
    if (usePhotoStore.getState().photos[photoId]?.layout?.guides?.length)
      return;
    say(guides ? msg('Guides are shown') : msg('Guides are hidden'));
  },
  'view.grid': (photoId) => {
    const photo = usePhotoStore.getState().photos[photoId];
    showGrid(photoId, !photo?.layout?.grid?.visible);
  },
  'view.snap': (photoId) => {
    const { photos, edit } = usePhotoStore.getState();
    const snap = photos[photoId]?.layout?.snap === false;
    edit(photoId, (photo) => setMeasure(photo, { snap }));
    say(snap ? msg('Snapping is on') : msg('Snapping is off'));
  },
  'view.focus': (photoId) => {
    const focus = !useStageAids.getState().focus;
    setStageAids({ focus });
    if (!focus) return;
    void openFocus(photoId).then((found) => {
      if (!found) {
        say(msg('This photo’s file doesn’t say where it was focused.'));
      }
    });
  },
};

/** Does what a key of these asks; false when it is another's. */
export function flipStageAid(photoId: string, command: string | null) {
  const flip = FLIP[command as keyof typeof FLIP];
  flip?.(photoId);
  return !!flip;
}
