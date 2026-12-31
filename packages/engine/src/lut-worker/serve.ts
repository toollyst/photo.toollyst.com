import { lutAsset, parseCube } from '../core/color/lut';
import { smallLut, smallLutBytes } from '../core/color/lut-small';
import type { LutWorkerMessage, LutWorkerRequest, ReadLut } from './protocol';

/*
 * The LUT worker's answers: a `.cube` file read into its own table, named
 * by what it holds, and the small table it is looked at by.
 */

export async function readCube(file: Blob, whole: boolean): Promise<ReadLut> {
  const table = parseCube(new Uint8Array(await file.arrayBuffer()));
  const small = smallLutBytes(smallLut(table)) as Uint8Array<ArrayBuffer>;
  const { id: asset, blob } = lutAsset(table);
  return {
    asset,
    title: table.title,
    small,
    ...(whole ? { table: blob } : {}),
  };
}

/** Answers the window's requests on `post`, handing over what it made. */
export function serveLuts(
  post: (message: LutWorkerMessage, transfer: Transferable[]) => void,
): (request: LutWorkerRequest) => Promise<void> {
  return async ({ id, file, whole }) => {
    try {
      const value = await readCube(file, whole);
      post({ id, value }, [value.small.buffer]);
    } catch (error) {
      post(
        {
          id,
          error:
            error instanceof Error ? error.message : 'It is not a .cube file.',
        },
        [],
      );
    }
  };
}
