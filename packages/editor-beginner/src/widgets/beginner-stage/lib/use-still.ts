import { withoutPicture, withoutStayingMask } from '@photo/doc';
import {
  type CoverOf,
  coverOf,
  type Photo,
  pictureWithSoon,
  type StageImage,
  usePhotoStore,
  useShownPixels,
} from '@photo/editor';
import { type Area, renderEngine } from '@photo/engine';
import { useEffect, useMemo, useState } from 'react';

import { photoKey } from '../../../shared/lib/photo-key';
import type { Bending } from '../../../shared/model/bending';

/** The photo without what bends it, and on a picture alone, that one and the photo without it. */
export type Still = {
  /** Another each time its pixels are. */
  id: number;
  picture: ImageBitmap;
  solid: CoverOf | null;
  under: ImageBitmap | null;
  /** What of that is seen through a mask that stays as it bends. */
  through: CoverOf | null;
};

type Kept = Still & {
  /** The photo it is of, without its bend. */
  key: string;
  /** The layer that bends it, and the photo's steps then. */
  stepId: string | null;
  steps: Photo['steps'];
  /** Its long side. */
  side: number;
  /** Its pixels are the stage's, which lets go of them as it shows others. */
  lent: boolean;
};

let nextId = 1;

const longSide = ({ width, height }: { width: number; height: number }) =>
  Math.max(width, height);

/**
 * What a photo bent by a tool is bent from, in the pixels the stage shows it
 * in: those of the stage itself where nothing bends it yet, else drawn
 * without the layer that does. Null until it is there. `bent`: the photo was
 * just bent by hand, and what it is bent from is the same.
 */
export function useStill(
  photo: Photo,
  image: StageImage,
  bending: Pick<Bending, 'stepId' | 'layer'> | null,
  bent: boolean,
  /** How large, on its long side, a picture of it is asked for where it is shown now; another function each time that is elsewhere. */
  sideNow: () => number,
): Still | null {
  const { id, steps, groups, source } = photo;
  const { stepId = null, layer = null } = bending ?? {};
  const shown = useShownPixels((s) => s[id]);
  const computing = usePhotoStore((s) => !!s.computing[id]);
  const [still, setStill] = useState<Kept | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: what it is drawn from
  const { without, key } = useMemo(() => {
    const without = {
      steps: stepId ? steps.filter((step) => step.id !== stepId) : steps,
      groups,
    };
    return { without, key: `${photoKey(photo, without)} ${layer}` };
  }, [id, steps, groups, stepId, layer]);

  // Bent by the hand that is on it: what was under the bend is as it was.
  const same =
    bent &&
    still &&
    still.key !== key &&
    still.steps !== steps &&
    (still.stepId === stepId || still.stepId === null);
  if (same) setStill({ ...still, key, stepId, steps });

  const on = !!bending;
  const { frame } = image;
  /** The stage shows the photo itself, whole. */
  const drawn =
    !!shown &&
    !!frame &&
    !frame.preview &&
    !computing &&
    shown.version === frame.version;
  const own = !stepId && !layer && !image.url;
  const lent = !!still?.lent;
  const stale = lent && !(own && still?.picture === shown?.bitmap);
  /** How large what is there of it is; 0: nothing is. */
  const has = still?.key === key && !stale ? still.side : 0;

  useEffect(() => {
    if (!on || (lent && has)) return;
    const side = sideNow();
    if (has >= side) return;
    const put = (next: Omit<Kept, 'id' | 'key' | 'stepId' | 'steps'>) =>
      setStill({ ...next, id: nextId++, key, stepId, steps });
    if (own) {
      if (!drawn) return;
      const picture = shown.bitmap;
      put({
        picture,
        side: longSide(picture),
        lent: true,
        solid: null,
        under: null,
        through: null,
      });
      return;
    }
    let gone = false;
    const live = () => !gone;
    const ask = (doc: typeof without) =>
      pictureWithSoon(id, () => doc, live, {
        keptOnly: true,
        full: true,
        side,
      });
    /** The photo as it was opened, which the stage shows by its file. */
    const opened = async () => {
      void renderEngine.open(id, source.blob);
      return renderEngine.frame(id, 'source', { maxSide: side });
    };
    const area: Area | null = layer
      ? {
          parts: [{ op: 'add', shape: { kind: 'layer', id: layer } }],
          feather: 0,
          invert: false,
        }
      : null;
    const whole = { ...photo, ...without };
    const bare = layer && withoutStayingMask(whole, layer);
    Promise.all([
      without.steps.length ? ask(bare || without) : opened(),
      area && coverOf(id, area, bare || without),
      layer ? ask(withoutPicture(whole, layer)) : null,
      bare && area ? coverOf(id, area, without) : null,
    ]).then(
      ([picture, solid, under, through]) => {
        if (gone || !picture || (layer && (!solid || !under))) {
          picture?.close();
          under?.close();
          return;
        }
        put({ picture, side, lent: false, solid, under, through });
      },
      // Made of what a model drew that isn't kept: it is seen once it is drawn.
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [
    on,
    has,
    lent,
    own,
    drawn,
    shown,
    sideNow,
    id,
    key,
    stepId,
    steps,
    layer,
    photo,
    source,
    without,
  ]);

  // Let go of once others are there, or none is wanted.
  const mine = still?.lent ? null : (still?.picture ?? null);
  const under = still?.under ?? null;
  useEffect(() => () => mine?.close(), [mine]);
  useEffect(() => () => under?.close(), [under]);
  if (!on && still) setStill(null);

  return still?.key === key ? still : null;
}
