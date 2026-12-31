import type { Piece } from '../../core/pixels/pieces';
import type { OutputSettings } from '../../core/types';
import { createCanvas } from '../canvas';
import {
  DEFAULT_OUTPUT,
  type Encoded,
  type EncodeWork,
  encodeBitmap,
  encodePicture,
  thumbnailOf,
} from '../encode';
import { framedPicture } from '../gpu/frame';
import { closePicture, type Picture } from '../gpu/picture';
import { thumbnailFileOf } from '../gpu/readout';
import type { TileReport } from '../protocol';
import { type Settings, STALE } from '../state';

/*
 * Worker only. The pieces of a result saved as files of their own: a
 * split's grid cells or a design's artboards (`piecesOf`), a file a piece.
 * From the 8-bit engine's bitmap, or the GPU engine's picture: a piece's
 * box copied out exactly, then read as its file takes it.
 */

/** Cuts a piece out of the picture: clear where it reaches past it. */
export function cutPiece(bitmap: ImageBitmap, piece: Piece): ImageBitmap {
  const [canvas, context] = createCanvas(piece.width, piece.height);
  context.drawImage(bitmap, -piece.x, -piece.y);
  return canvas.transferToImageBitmap();
}

/**
 * `cutPiece` on the GPU: the piece's box of the picture, its pixels
 * exactly, over `background` (straight RGBA, 0–1; clear by default) where
 * it reaches past the picture or the picture shows through. A new picture.
 */
export function cutPiecePicture(
  device: GPUDevice,
  picture: Picture,
  piece: Piece,
  background: readonly [number, number, number, number] = [0, 0, 0, 0],
): Picture {
  return framedPicture(
    device,
    picture,
    { width: piece.width, height: piece.height },
    { at: { x: -piece.x, y: -piece.y }, background },
  );
}

/** One piece's file and thumbnail, from what it was cut into. */
type PieceFiles = (
  piece: Piece,
  output: OutputSettings,
) => Promise<{ encoded: Encoded; thumb: Blob }>;

/** Every piece's file in order, as `files` makes each. */
async function encodeEach(
  pieces: readonly Piece[],
  settings: Settings,
  live: () => boolean,
  files: PieceFiles,
): Promise<TileReport[]> {
  const tiles: TileReport[] = [];
  for (const piece of pieces) {
    if (!live()) throw STALE;
    const { encoded, thumb } = await files(
      piece,
      settings.output ?? DEFAULT_OUTPUT,
    );
    tiles.push({
      blob: encoded.blob,
      width: encoded.width,
      height: encoded.height,
      thumb,
      ...(piece.name === undefined ? {} : { name: piece.name }),
    });
  }
  return tiles;
}

/** Encodes every piece of the result, in order, as the output settings say. */
export function encodePieces(
  bitmap: ImageBitmap,
  pieces: readonly Piece[],
  settings: Settings,
  sourceType: string,
  live: () => boolean,
): Promise<TileReport[]> {
  return encodeEach(pieces, settings, live, async (piece, output) => {
    const tile = cutPiece(bitmap, piece);
    try {
      return {
        encoded: await encodeBitmap(tile, output, sourceType),
        thumb: await thumbnailOf(tile),
      };
    } finally {
      tile.close();
    }
  });
}

/**
 * `encodePieces` for the GPU engine's picture: each piece's box copied
 * out (`cutPiecePicture`), then encoded (`encodePicture`), never the
 * whole picture read back. `picture` is left to the caller.
 */
export function encodePiecesOfPicture(
  device: GPUDevice,
  picture: Picture,
  pieces: readonly Piece[],
  settings: Settings,
  sourceType: string,
  live: () => boolean,
  sourceBits?: number,
  light = false,
  work?: EncodeWork,
): Promise<TileReport[]> {
  return encodeEach(pieces, settings, live, async (piece, output) => {
    const tile = cutPiecePicture(device, picture, piece);
    try {
      return {
        encoded: await encodePicture(
          device,
          tile,
          output,
          sourceType,
          sourceBits,
          light,
          work,
        ),
        thumb: await thumbnailFileOf(device, tile, undefined, light),
      };
    } finally {
      closePicture(device, tile);
    }
  });
}
