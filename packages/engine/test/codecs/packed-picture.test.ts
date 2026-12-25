import { describe, expect, it } from 'vitest';
import {
  assemblePacked,
  PACKED_ROWS,
  packedLayout,
  packRows,
  SAMPLES,
  unpackRows,
} from '../../src/codecs/packed-picture';
import { seededRandom } from '../../src/render/random';

const WIDTH = 90;
const HEIGHT = PACKED_ROWS + 41;
const STRIDE = WIDTH * SAMPLES;

function picture() {
  const next = seededRandom(9);
  return Uint8ClampedArray.from(
    { length: STRIDE * HEIGHT },
    (_, i) => ((i % STRIDE) / STRIDE) * 200 + next() * 6,
  );
}

async function packed(data: Uint8ClampedArray) {
  const bands: Uint8Array[] = [];
  for (let top = 0; top < HEIGHT; top += PACKED_ROWS) {
    bands.push(
      await packRows(
        data.subarray(top * STRIDE, (top + PACKED_ROWS) * STRIDE),
        STRIDE,
      ),
    );
  }
  return assemblePacked({ width: WIDTH, height: HEIGHT }, bands);
}

describe('a picture the app keeps', () => {
  it('comes back byte for byte, its bands on their own', async () => {
    const data = picture();
    const file = await packed(data);
    expect(file.size).toBeLessThan(data.length * 0.6);
    const { width, height, bands } = await packedLayout(file);
    expect([width, height, bands.length]).toEqual([WIDTH, HEIGHT, 2]);
    // The last first: each needs no other.
    for (const { top, rows, at, bytes } of [...bands].reverse()) {
      const band = new Uint8Array(
        await file.slice(at, at + bytes).arrayBuffer(),
      );
      const back = await unpackRows(band, STRIDE, rows);
      expect([...back]).toEqual([
        ...data.subarray(top * STRIDE, (top + rows) * STRIDE),
      ]);
    }
  });

  it('is refused when it is cut short, empty, or something else', async () => {
    const file = await packed(picture());
    for (const broken of [
      new Blob([]),
      file.slice(0, 30),
      file.slice(0, file.size - 1),
      new Blob(['a picture of another kind, long enough for a header']),
    ]) {
      await expect(packedLayout(broken)).rejects.toThrow('not a picture');
    }
  });
});
