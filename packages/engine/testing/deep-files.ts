import { encodeExr as exrFile } from '../src/codecs/exr';
import type { FloatPicture } from '../src/codecs/float-picture';
import { encodePng16 as pngFile } from '../src/codecs/png16';
import { encodeDeepTiff as tiffFile } from '../src/codecs/tiff';

/*
 * The deep writers' files as bytes, for a test that reads one back: the
 * writers give a Blob of parts.
 */

const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer());

export const encodeExr = async (
  picture: FloatPicture,
  options?: Parameters<typeof exrFile>[1],
) => bytesOf(await exrFile(picture, options));

export const encodePng16 = async (
  picture: FloatPicture,
  options?: Parameters<typeof pngFile>[1],
) => bytesOf(await pngFile(picture, options));

export const encodeDeepTiff = async (
  picture: FloatPicture,
  options: Parameters<typeof tiffFile>[1],
) => bytesOf((await tiffFile(picture, options)).blob);
