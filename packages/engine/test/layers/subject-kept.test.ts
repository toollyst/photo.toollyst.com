import { afterAll, describe, expect, it } from 'vitest';

import { MASKS, type SubjectMask } from '../../src/layers/cutout/segment';
import {
  givePicture,
  letGoOfPictures,
  letGoSparePictures,
  pictureFile,
} from '../../src/render/models/model-pictures';
import { fileThreads } from '../render/file-threads';

/*
 * The subject as the model found it goes to the photo's file and back whole:
 * the view it looked at, past the picture's edges too, and the finer cells
 * of its close look, each to the bit.
 */

const threads = fileThreads(1);
afterAll(() => threads.close());

const cells = (count: number, seed: number) =>
  Float32Array.from({ length: count }, (_, i) => Math.sin(i * seed) ** 2);

async function andBack(mask: SubjectMask): Promise<SubjectMask | null> {
  const key = `subject-${mask.data.length}-${mask.detail?.size ?? 0}`;
  const photo = {};
  MASKS.keep(key, mask, photo);
  const file = (await pictureFile(key)) as Blob;
  letGoOfPictures(photo);
  letGoSparePictures();
  givePicture(key, file, photo);
  return MASKS.read(key, photo);
}

describe('a subject found, kept', () => {
  it('comes back as it was, with its view and its close look', async () => {
    const plain: SubjectMask = {
      size: 32,
      data: cells(32 * 32, 0.37),
      view: {
        x: -0.4166666666666667,
        y: 0,
        width: 1.8333333333333335,
        height: 1,
      },
    };
    expect(await andBack(plain)).toEqual(plain);
    const close: SubjectMask = {
      size: 32,
      rows: 20,
      data: cells(32 * 20, 0.41),
      view: { x: 0, y: -0.2, width: 1, height: 1.4 },
      detail: {
        size: 50,
        rows: 41,
        data: cells(50 * 41, 0.13),
        area: { x: 0.123456789, y: 0.2, width: 0.3, height: 0.1 / 3 },
      },
    };
    expect(await andBack(close)).toEqual(close);
  });
});
