import { type Homography, invertHomography } from '../../core/place/placement';
import type { DepthRead } from '../../filters/depth-blur';
import type { RenderContext } from '../../layers/define';
import type { DepthMap } from '../../selection/depth';
import {
  depthByColor,
  type FineDepth,
} from '../../selection/edging/guided-all';
import { taken } from '../breath';
import { reading } from '../cache';
import { boxReader } from '../mask/area-edge';
import { holdElsewhere } from '../memory-budget';
import { pictureKey } from '../strokes/stroke-cache';
import { type Asker, lookingAt } from './answering';
import { cachedDepth } from './depth';

/*
 * Worker only. How far the things a layer is drawn on are: asked of the
 * photo's own picture, under what crops and turns it (`scene.ts`), when
 * that is what the layer is drawn on shows, else of that itself. Whatever
 * draws by depth, or asks how deep a place is, comes through here, so all
 * of it is one answer in one scale.
 */

/** How deep the things on a picture are: of which picture that is told, and where a place of this one is on that. */
export type SceneDepth = {
  map: DepthMap;
  /** From places (0–1) on this picture to those on the one it was asked of; null when it was asked of this one. */
  back: Homography | null;
};

type Asking = Pick<RenderContext, 'status' | 'scene'> & { asker?: Asker };

/** Runs `use` on the picture asked and its depth. */
export async function onSceneDepth<T>(
  input: ImageBitmap,
  { status, scene, asker }: Asking,
  use: (picture: ImageBitmap, depth: SceneDepth) => Promise<T>,
): Promise<T> {
  const back = scene && invertHomography(scene.map);
  if (!scene || !back) {
    return use(input, {
      map: await cachedDepth(input, status, asker),
      back: null,
    });
  }
  return scene.own(async (picture) =>
    use(picture, {
      map: await cachedDepth(
        picture,
        status,
        lookingAt(asker, { saw: 'photo' }),
      ),
      back,
    }),
  );
}

type Kept = { name: string; made: Promise<FineDepth>; bytes: number };

/** A photo's at full size and on its smaller copy, for two photos. */
const KEPT = 4;
let kept: Kept[] = [];

function tell() {
  const bytes = kept.reduce((sum, each) => sum + each.bytes, 0);
  // All of it is worked out again when it is asked for.
  holdElsewhere('depths', { bytes, idle: bytes }, () => {
    kept = [];
    tell();
  });
}

/**
 * A picture's depth on its own pixels, kept: once a picture, whatever is
 * in focus. What draws with it may be replaced meanwhile; this goes on, for
 * the next one wants the same.
 */
export async function fineDepth(
  picture: ImageBitmap,
  map: DepthMap,
): Promise<DepthRead> {
  const name = `${pictureKey(picture)} ${pictureKey(map)}`;
  let found = kept.find((each) => each.name === name);
  if (!found) {
    const { width, height } = picture;
    found = {
      name,
      bytes: width * height * 2,
      made: reading([picture], () =>
        taken(depthByColor(map, { width, height }, boxReader(picture))),
      ),
    };
    const own = found;
    own.made.catch(() => {
      kept = kept.filter((each) => each !== own);
      tell();
    });
  }
  const own = found;
  kept = [own, ...kept.filter((each) => each !== own)].slice(0, KEPT);
  tell();
  return { map, fine: await own.made };
}
