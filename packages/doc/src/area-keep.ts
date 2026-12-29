import type { AreaShape } from '@photo/engine';

import { areaJob, pieceSees } from './area';
import {
  areasOf,
  covers,
  extended,
  type KeptPicture,
  type Piece,
  piecesOf,
} from './area-kept';
import type { PhotoDocument } from './document';
import type { PhotoPorts } from './flows';

/*
 * The pictures of what is selected (`area-kept.ts`) drawn: those that aren't
 * there, and those the picture there is now reaches past, a crop let out
 * again: found on what came to light alone, what was there before as it was.
 */

/** The picture of a piece with nothing in it: a box off the photo, so it isn't looked for again until a crop moves. */
const NOWHERE: AreaShape = {
  kind: 'rect',
  rect: { x: -2, y: -2, width: 0.5, height: 0.5 },
};

type Selected = Pick<
  PhotoDocument,
  'steps' | 'groups' | 'area' | 'channels' | 'drawn'
>;

/** The pieces of what is selected and saved whose picture is to be drawn, each once, those others are drawn from first. */
export function piecesToDraw(photo: Selected): Piece[] {
  const { drawn = [] } = photo;
  const seen = new Set(
    drawn.flatMap(({ of, shape }) => (covers(shape) ? [of] : [])),
  );
  return areasOf(photo)
    .flatMap(piecesOf)
    .filter(({ name }) => !seen.has(name) && seen.add(name));
}

/**
 * Draws what `piecesToDraw` says, one after another while `isWanted`, each
 * on those before it: their pictures, to go before the ones there are, and
 * the assets made for them.
 */
export async function drawPieces(
  photo: Selected,
  { maskAsset }: Pick<PhotoPorts, 'maskAsset'>,
  isWanted: () => boolean = () => true,
): Promise<{ drawn: KeptPicture[]; assets: string[] }> {
  const { drawn: before = [] } = photo;
  const made: KeptPicture[] = [];
  const assets: string[] = [];
  for (const { area, name } of piecesToDraw(photo)) {
    if (!isWanted()) break;
    const was = before.find(({ of }) => of === name)?.shape;
    // Not of itself: what there is of it is of less than there is now.
    const drawn = [...made, ...before.filter(({ of }) => of !== name)];
    const job = areaJob({ ...photo, drawn }, was ? extended(area, was) : area);
    const pixels = job && (await maskAsset(job));
    if (pixels) assets.push(pixels.assetId);
    made.push({
      of: name,
      shape: pixels
        ? {
            kind: 'pixels',
            asset: pixels.assetId,
            ...(pixels.bounds ? { bounds: pixels.bounds } : {}),
          }
        : NOWHERE,
      saw: pieceSees(photo, area),
    });
  }
  return { drawn: made, assets };
}
