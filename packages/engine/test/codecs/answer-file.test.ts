import { deflateSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

import {
  answerFile,
  joinPlanes,
  planesIn,
  readAnswerFile,
} from '../../src/codecs/answer-file';

/*
 * What a model said is kept to the bit: a mask drawn from the file is the
 * mask that was drawn from the model.
 */

const deflate = async (bytes: Uint8Array) => new Uint8Array(deflateSync(bytes));
const inflate = async (packed: Blob) =>
  new Uint8Array(inflateSync(new Uint8Array(await packed.arrayBuffer())));

/** Numbers as a model gives them: none is a neat one. */
const likelihoods = Float32Array.from(
  { length: 999 },
  (_, i) => 1 / (1 + Math.exp(-Math.sin(i / 7) * 5)),
);
const labels = Uint8ClampedArray.from({ length: 333 }, (_, i) => i % 7);
const about = { size: 37, view: { x: -0.2, y: 0, width: 1.4, height: 1 } };

async function kept(planes: Record<string, Float32Array | Uint8ClampedArray>) {
  const { head, bytes } = joinPlanes({ about, planes });
  const file = await answerFile(head, bytes, deflate);
  const read = await readAnswerFile(file, inflate);
  return { file, back: planesIn(read.head, read.bytes) };
}

describe('an answer’s file', () => {
  it('gives back every bit of its planes, floats and bytes, and what they are of', async () => {
    const odd = Float32Array.from([0, -0, 1e-40, Number.POSITIVE_INFINITY, 3]);
    // A byte plane of an odd length before floats: they still lie where they can be read.
    const { back } = await kept({ labels, likelihoods, odd });
    expect(back.about).toEqual(about);
    expect(Object.keys(back.planes).sort()).toEqual([
      'labels',
      'likelihoods',
      'odd',
    ]);
    expect(back.planes.labels).toEqual(labels);
    for (const [name, plane] of [
      ['likelihoods', likelihoods],
      ['odd', odd],
    ] as const) {
      const read = back.planes[name] as Float32Array;
      expect(read).toBeInstanceOf(Float32Array);
      expect(new Uint32Array(read.slice().buffer)).toEqual(
        new Uint32Array(plane.slice().buffer),
      );
    }
  });

  it('keeps part of a larger array alone', async () => {
    const { back } = await kept({ part: likelihoods.subarray(100, 200) });
    expect(back.planes.part).toEqual(likelihoods.slice(100, 200));
  });

  it('is smaller than the floats as they are', async () => {
    // Soft all over, as a mask's edge or a depth is: no two cells alike.
    const smooth = Float32Array.from({ length: 320 * 320 }, (_, i) => {
      const x = (i % 320) / 320;
      const y = Math.floor(i / 320) / 320;
      return 1 / (1 + Math.exp(4 * Math.hypot(x - 0.43, y - 0.61) - 2));
    });
    const { file } = await kept({ smooth });
    const plain = deflateSync(new Uint8Array(smooth.buffer)).length;
    expect(file.size).toBeLessThan(plain);
  });

  it('says so when it is another file, is cut short, or has a head that isn’t one', async () => {
    const { file } = await kept({ likelihoods });
    const read = (blob: Blob) => readAnswerFile(blob, inflate);
    await expect(read(new Blob([]))).rejects.toThrow();
    await expect(read(new Blob(['a photo, not an answer']))).rejects.toThrow();
    await expect(read(file.slice(0, 30))).rejects.toThrow();
    await expect(read(file.slice(0, file.size - 40))).rejects.toThrow();
    const bytes = new Uint8Array(await file.arrayBuffer());
    bytes[20] = 0;
    await expect(read(new Blob([bytes]))).rejects.toThrow();
  });
});
