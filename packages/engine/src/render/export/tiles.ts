import type { Piece } from '../../core/pieces';
import { createCanvas } from '../canvas';
import { DEFAULT_OUTPUT, encodeBitmap, thumbnailOf } from '../encode';
import type { TileReport } from '../protocol';
import { type Settings, STALE } from '../state';

/*
 * Worker only. The pieces of a result saved as files of their own: a
 * split's grid cells or a design's artboards (`piecesOf`), a file a piece.
 */

/** Cuts a piece out of the picture: clear where it reaches past it. */
export function cutPiece(bitmap: ImageBitmap, piece: Piece): ImageBitmap {
  const [canvas, context] = createCanvas(piece.width, piece.height);
  context.drawImage(bitmap, -piece.x, -piece.y);
  return canvas.transferToImageBitmap();
}

/** Encodes every piece of the result, in order, as the output settings say. */
export async function encodePieces(
  bitmap: ImageBitmap,
  pieces: readonly Piece[],
  settings: Settings,
  sourceType: string,
  live: () => boolean,
): Promise<TileReport[]> {
  const tiles: TileReport[] = [];
  for (const piece of pieces) {
    if (!live()) throw STALE;
    const tile = cutPiece(bitmap, piece);
    try {
      const encoded = await encodeBitmap(
        tile,
        settings.output ?? DEFAULT_OUTPUT,
        sourceType,
      );
      tiles.push({
        blob: encoded.blob,
        width: encoded.width,
        height: encoded.height,
        thumb: await thumbnailOf(tile),
        ...(piece.name === undefined ? {} : { name: piece.name }),
      });
    } finally {
      tile.close();
    }
  }
  return tiles;
}
