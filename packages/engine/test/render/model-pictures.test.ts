import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { setMemoryBudget, useScratch } from '../../src/render/cache';
import {
  givePicture,
  isWhole,
  keepPiece,
  keepWhole,
  letGoModelPictures,
  letGoOfPictures,
  letGoSparePictures,
  modelPicture,
  modelPictureBytes,
  pictureFile,
  pieceOf,
  wholeOf,
} from '../../src/render/model-pictures';
import type { Scratch } from '../../src/render/scratch';
import { fileThreads } from './file-threads';

/*
 * What a model drew of a picture is minutes of work: kept while memory
 * allows, on the disk past it, and let go only when there is no room there.
 */

const threads = fileThreads(2);
afterAll(() => threads.close());

/** A disk's scratch that takes so many bytes. */
function disk(room = Number.POSITIVE_INFINITY) {
  const files = new Map<string, ArrayBuffer>();
  let used = 0;
  const scratch: Scratch = {
    async write(data) {
      if (used + data.byteLength > room) return null;
      used += data.byteLength;
      const name = `f${files.size}`;
      files.set(
        name,
        new Uint8Array(data.buffer.slice(0) as ArrayBuffer).buffer,
      );
      return name;
    },
    read: async (name) => (files.get(name) as ArrayBuffer).slice(0),
    remove: (name) => void files.delete(name),
    setRoom: () => {},
    free: () => Math.max(0, room - used),
  };
  return { scratch, files };
}

const SIZE = { width: 40, height: 30 };
const bytes = (value: number, length = SIZE.width * SIZE.height * 3) =>
  new Uint8ClampedArray(length).fill(value);
const settle = () => new Promise((done) => setTimeout(done, 5));

let count = 0;
const key = () => `test-${++count}`;
const photo = {};

afterEach(() => {
  letGoOfPictures(photo);
  letGoSparePictures();
  useScratch(null);
  setMemoryBudget(1e9);
});

describe('what a model drew of a picture', () => {
  it('is kept in pieces, then whole, while a photo holds it', async () => {
    const mine = modelPicture(key(), SIZE, photo);
    keepPiece(mine, 2, bytes(7, 30));
    expect(isWhole(mine)).toBe(false);
    expect((await pieceOf(mine, 2))?.[0]).toBe(7);
    expect(modelPicture(mine.key, SIZE)).toBe(mine);
    keepWhole(mine, bytes(9));
    expect(mine.pieces.size).toBe(0);
    expect((await wholeOf(mine))?.[5]).toBe(9);
    expect(letGoSparePictures()).toBe(0);
    letGoOfPictures(photo);
    expect(letGoSparePictures()).toBe(bytes(0).length);
    expect(modelPicture(mine.key, SIZE)).not.toBe(mine);
  });

  it('goes to the disk when memory is short, the oldest first, and comes back as it was', async () => {
    const { scratch, files } = disk();
    useScratch(scratch);
    const [old, late] = [key(), key()].map((each, i) => {
      const picture = modelPicture(each, SIZE, photo);
      keepWhole(picture, bytes(i + 1));
      return picture;
    });
    expect(letGoModelPictures(10)).toBe(bytes(0).length);
    await settle();
    expect(old.whole?.data).toBeNull();
    expect(late.whole?.data).not.toBeNull();
    expect(files.size).toBe(1);
    expect((await wholeOf(old))?.[0]).toBe(1);
    // There already: let go again without writing.
    letGoModelPictures(modelPictureBytes());
    await settle();
    expect(files.size).toBe(2);
    expect(modelPictureBytes()).toBe(0);
  });

  it('stays in memory when the disk has no room, but for what no layer reads now', async () => {
    useScratch(disk(10).scratch);
    const [undone, used, copy, full] = [1, 2, 3, 4].map((value) => {
      const picture = modelPicture(key(), SIZE, photo);
      keepWhole(picture, bytes(value));
      return picture;
    });
    // At work still: its pieces are as dear.
    const other = {};
    const atWork = modelPicture(key(), SIZE, other);
    keepPiece(atWork, 0, bytes(5, 30));
    expect(letGoModelPictures(1e6)).toBe(0);
    expect((await wholeOf(undone))?.[0]).toBe(1);
    for (const each of [used, copy, full]) modelPicture(each.key, SIZE);
    letGoModelPictures(1e6, { inUse: new Set([used.key]) });
    expect(await wholeOf(undone)).toBeNull();
    expect(isWhole(undone)).toBe(false);
    for (const [i, each] of [used, copy, full].entries()) {
      expect((await wholeOf(each))?.[0]).toBe(i + 2);
    }
    expect((await pieceOf(atWork, 0))?.[0]).toBe(5);
    letGoOfPictures(other);
  });

  it('is written as a file and read back from it, by its name alone', async () => {
    const name = key();
    const mine = modelPicture(name, SIZE, photo);
    expect(await pictureFile(name)).toBeNull();
    const data = Uint8ClampedArray.from(bytes(0), (_, i) => (i * 7) % 256);
    keepWhole(mine, data);
    const file = (await pictureFile(name)) as Blob;
    letGoOfPictures(photo);
    letGoSparePictures();
    givePicture(name, file, photo);
    const back = modelPicture(name, SIZE, photo);
    expect(isWhole(back)).toBe(true);
    expect(await wholeOf(back)).toEqual(data);
    // A file that isn't one: the model draws it again.
    const other = key();
    givePicture(other, new Blob(['broken, and long enough']), photo);
    const lost = modelPicture(other, SIZE, photo);
    expect(await wholeOf(lost)).toBeNull();
    expect(isWhole(lost)).toBe(false);
  });
});
