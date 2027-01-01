import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  forgetKeptLists,
  loadCollections,
  loadPeople,
  loadSmall,
  loadStacks,
  readWorksAgain,
  useWorksStore,
  type WorkRecord,
} from '../../src/entities/work';
import { startWorksFollowing } from '../../src/features/works';
import { registerPlatform } from '../../src/shared/platform';
import {
  bringPhotosFile,
  findPhotosIn,
  lookAtPhotosFile,
  photosFile,
  readPhotosFile,
  type WhenBoth,
} from '../../src/widgets/library-file';

/*
 * A library carried to another device in a file: all of it there, and
 * nothing of the one there lost.
 */

/** A device: what the app keeps on it, and the person's files. */
function device() {
  const files = new Map<string, Blob>();
  const photos = new Map<string, File>();
  const store: Partial<FileStore> = {
    read: async (path) => {
      const blob = files.get(path);
      return blob ? new File([blob], path) : null;
    },
    size: async (path) => files.get(path)?.size ?? null,
    write: async (path, data) => void files.set(path, new Blob([data])),
    remove: async (path) => {
      for (const name of [...files.keys()]) {
        if (name === path || name.startsWith(`${path}/`)) files.delete(name);
      }
    },
    folders: async (path) => [
      ...new Set(
        [...files.keys()]
          .filter((name) => name.startsWith(`${path}/`))
          .map((name) => name.slice(path.length + 1).split('/')[0]),
      ),
    ],
  };
  return { files, photos, store };
}
type Device = ReturnType<typeof device>;

/** The app on that device from here on, as it opens there. */
async function on({ photos, store }: Device) {
  await forgetKeptLists();
  registerPlatform({
    files: store,
    settings: { get: () => null, set: () => {}, remove: () => {} },
    photos: {
      has: async (ref: string) => photos.has(ref),
      open: async (ref: string) => photos.get(ref) ?? 'missing',
      stamp: async (ref: string) => {
        const file = photos.get(ref);
        return file && { size: file.size, modified: file.lastModified };
      },
      remember: async (file: File) => {
        const ref = `here/${file.webkitRelativePath || file.name}`;
        photos.set(ref, file);
        return ref;
      },
      forget: async () => {},
    },
  } as unknown as Platform);
  useWorksStore.setState({ works: null });
  await readWorksAgain();
}

const step = (exposure: number) => ({
  id: `step-${exposure}`,
  toolId: 'layer:adjust',
  values: { exposure },
  overrides: {},
});

/** A photo of Recent: how much brighter it was made, and more of what is said of it. */
function put(
  { files }: Device,
  id: string,
  {
    name = `${id}.jpg`,
    exposure = 0,
    at = 1000,
    rating = 0,
    keywords = [] as string[],
    more = {} as Partial<WorkRecord>,
    also = {} as Record<string, string>,
  } = {},
) {
  const record = {
    version: 3,
    id,
    name,
    createdAt: 1,
    updatedAt: at,
    width: 6000,
    height: 4000,
    source: {
      kind: 'file',
      ref: `there/${name}`,
      name,
      type: 'image/jpeg',
      size: name.length,
      modified: 5,
    },
    editedBy: null,
    thumb: { type: 'image/webp', width: 560, height: 373 },
    assets: [],
    linked: {},
    edited: exposure !== 0,
    info: {
      rating,
      flag: null,
      label: null,
      keywords,
      title: null,
      caption: null,
      creator: null,
      copyright: null,
    },
    file: { camera: 'X-T5' },
    ...more,
  };
  const all = {
    'work.json': JSON.stringify(record),
    'document.json': JSON.stringify({
      version: 1,
      steps: exposure ? [step(exposure)] : [],
      groups: {},
      selection: { kind: 'output' },
    }),
    thumb: `thumb of ${id}`,
    ...also,
  };
  for (const [path, text] of Object.entries(all)) {
    files.set(`works/${id}/${path}`, new Blob([text]));
  }
}

const textOf = (from: Device, path: string) => from.files.get(path)?.text();
const recordOf = async (from: Device, id: string) =>
  JSON.parse((await textOf(from, `works/${id}/work.json`)) ?? 'null');
const exposureOf = async (from: Device, id: string) =>
  JSON.parse((await textOf(from, `works/${id}/document.json`)) ?? 'null')
    ?.steps[0]?.values.exposure ?? 0;
const works = () => useWorksStore.getState().works ?? [];

/** Makes the file on one device and brings it in on another. */
async function carry(
  from: Device,
  to: Device,
  whenBoth?: WhenBoth,
  ids?: string[],
) {
  await on(from);
  const made = await photosFile({ ids: ids ?? null });
  await on(to);
  const look = await lookAtPhotosFile(await readPhotosFile(made.file));
  return { made, look, done: await bringPhotosFile(look, { whenBoth }) };
}

let there: Device;
let here: Device;
beforeEach(() => {
  there = device();
  here = device();
});

describe('a library in an empty one', () => {
  it('is all there: 200 photos, what was done to them, and what is about them', async () => {
    for (let i = 0; i < 200; i++) {
      put(there, `w${i}`, {
        exposure: i % 3 ? i : 0,
        rating: i % 6,
        keywords: i % 2 ? ['sea'] : [],
        more: {
          assets: i % 10 ? [] : [`pixels-${i}`],
          ...(i % 5
            ? {}
            : {
                history: {
                  files: ['0'],
                  past: { assets: [], answers: [] },
                },
              }),
        },
        also: {
          ...(i % 10 ? {} : { [`assets/pixels-${i}`]: 'x'.repeat(i) }),
          ...(i % 5 ? {} : { 'history/0': `what was done to ${i}` }),
          ...(i % 20 ? {} : { small: `small ${i}` }),
        },
      });
    }
    const lists = {
      collections: [
        { id: 'set', name: 'Trips', set: true },
        { id: 'c', name: 'Best', in: 'set', works: ['w3', 'w1', 'w199'] },
        { id: 'm', name: 'Stars', smart: { minRating: 4 } },
      ],
      stacks: [{ id: 's', works: ['w5', 'w6'] }],
      keywords: [{ name: 'Nature' }, { name: 'sea', parent: 'Nature' }],
      people: {
        people: [{ id: 'p', name: 'Mina' }],
        faces: {
          w7: [
            {
              id: 'f',
              box: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
              vector: [1, 0],
              person: 'p',
            },
          ],
        },
        scanned: { w7: 9 },
      },
      small: Object.fromEntries(
        Array.from({ length: 10 }, (_, i) => [
          `w${i * 20}`,
          { side: 2560, bytes: 8 },
        ]),
      ),
    };
    for (const [name, list] of Object.entries(lists)) {
      there.files.set(`library/${name}.json`, new Blob([JSON.stringify(list)]));
    }
    const before = new Map(
      await Promise.all(
        [...there.files]
          .filter(([path]) => path.startsWith('works/'))
          .map(async ([path, blob]) => [path, await blob.text()] as const),
      ),
    );

    const { look, done } = await carry(there, here);
    expect(look).toMatchObject({ count: 200, fresh: 200, differ: 0 });
    expect(done.came).toHaveLength(200);
    // None of the person's files came: each is to be found here.
    expect(done.missing).toHaveLength(200);
    expect(works()).toHaveLength(200);
    for (const [path, text] of before) {
      const now = await textOf(here, path);
      if (path.endsWith('/work.json')) {
        expect(JSON.parse(now ?? '')).toEqual(JSON.parse(text));
      } else expect(now, path).toBe(text);
    }
    expect(
      [...here.files.keys()].filter((path) => path.startsWith('works/')),
    ).toHaveLength(before.size);
    expect(await loadCollections()).toEqual(lists.collections);
    expect(await loadStacks()).toEqual(lists.stacks);
    expect(await loadPeople()).toEqual(lists.people);
    expect(await loadSmall()).toEqual(lists.small);

    // Brought in once more, nothing changes.
    const again = await carry(there, here);
    expect(again.done).toMatchObject({
      came: [],
      changed: [],
      copies: [],
      same: 200,
    });
    expect(await loadCollections()).toEqual(lists.collections);
  });

  it('some photos alone bring what is about them alone', async () => {
    put(there, 'a');
    put(there, 'b');
    there.files.set(
      'library/collections.json',
      new Blob([
        JSON.stringify([
          { id: '1', name: 'A', works: ['a', 'b'] },
          { id: '2', name: 'B', works: ['b'] },
        ]),
      ]),
    );
    await carry(there, here, undefined, ['a']);
    expect(works().map(({ id }) => id)).toEqual(['a']);
    expect(await loadCollections()).toEqual([
      { id: '1', name: 'A', works: ['a'] },
    ]);
  });
});

describe('a photo that is in both', () => {
  it('edited there alone takes its place', async () => {
    put(here, 'a');
    put(there, 'a', { exposure: 30, rating: 4, at: 2000 });
    const { look, done } = await carry(there, here);
    expect(look.differ).toBe(0);
    expect(done).toMatchObject({ changed: ['a'], copies: [] });
    expect(await exposureOf(here, 'a')).toBe(30);
    expect(works()[0].info.rating).toBe(4);
  });

  it('edited here alone stays', async () => {
    put(here, 'a', { exposure: 30, at: 2000 });
    put(there, 'a');
    const { done } = await carry(there, here);
    expect(done).toMatchObject({ changed: [], copies: [], same: 1 });
    expect(await exposureOf(here, 'a')).toBe(30);
  });

  for (const [whenBoth, later, main, copy] of [
    ['both', 'there', 50, 30],
    ['both', 'here', 30, 50],
    ['newer', 'there', 50, null],
    ['newer', 'here', 30, null],
    ['mine', 'there', 30, null],
  ] as const) {
    it(`edited in both, later ${later}: ${whenBoth}`, async () => {
      put(here, 'a', {
        exposure: 30,
        at: later === 'here' ? 3000 : 1000,
        more: { assets: ['mine'] },
        also: { 'assets/mine': 'mine' },
      });
      put(there, 'a', { exposure: 50, at: 2000 });
      const { look, done } = await carry(there, here, whenBoth);
      expect(look.differ).toBe(1);
      expect(await exposureOf(here, 'a')).toBe(main);
      expect(done.copies).toHaveLength(copy === null ? 0 : 1);
      expect(works()).toHaveLength(copy === null ? 1 : 2);
      // Pixels go and stay with the one they are drawn on.
      const of30 = main === 30 ? 'a' : done.copies[0];
      if (of30) {
        expect(await textOf(here, `works/${of30}/assets/mine`)).toBe('mine');
      }
      if (main !== 30) {
        expect(await textOf(here, 'works/a/assets/mine')).toBeUndefined();
      }
      if (copy === null) return;
      expect(await exposureOf(here, done.copies[0])).toBe(copy);
      expect((await recordOf(here, done.copies[0])).name).toBe('a copy.jpg');
    });
  }

  it('found here by its own file already is not asked for again', async () => {
    put(here, 'a');
    const mine = await recordOf(here, 'a');
    mine.source.ref = 'mine/a.jpg';
    here.files.set('works/a/work.json', new Blob([JSON.stringify(mine)]));
    here.photos.set('mine/a.jpg', new File(['a.jpg'], 'a.jpg'));
    put(there, 'a', { exposure: 30, at: 2000 });
    // Another work on the same file, made there.
    put(there, 'b', { name: 'a.jpg', exposure: 9 });
    const { done } = await carry(there, here);
    expect(done.missing).toEqual([]);
    expect((await recordOf(here, 'a')).source.ref).toBe('mine/a.jpg');
    expect((await recordOf(here, 'b')).source.ref).toBe('mine/a.jpg');
  });

  it('imported on both with nothing done there is the one here, in its collections too', async () => {
    put(here, 'mine', { name: 'x.jpg', exposure: 20 });
    put(there, 'theirs', { name: 'x.jpg' });
    there.files.set(
      'library/collections.json',
      new Blob([JSON.stringify([{ id: '1', name: 'A', works: ['theirs'] }])]),
    );
    const { done } = await carry(there, here);
    expect(done).toMatchObject({ came: [], same: 1 });
    expect(works()).toHaveLength(1);
    expect(await loadCollections()).toEqual([
      { id: '1', name: 'A', works: ['mine'] },
    ]);
  });
});

describe('a file that isn’t one', () => {
  it('says so', async () => {
    await on(here);
    await expect(readPhotosFile(new Blob(['nothing']))).rejects.toThrow(
      'It is not a library of photos.',
    );
  });

  it('leaves no folder by a work’s id or an asset’s', async () => {
    put(there, 'a', {
      more: { assets: ['../../../out', 'fine'] },
      also: { 'assets/../../../out': 'bad', 'assets/fine': 'fine' },
    });
    await carry(there, here);
    expect(
      [...here.files.keys()].filter((path) => path.includes('..')),
    ).toEqual([]);
    expect(await textOf(here, 'works/a/assets/fine')).toBe('fine');
  });
});

describe('photos looked for in a folder', () => {
  const file = (path: string, text: string, modified = 5) => {
    const made = new File([text], path.split('/').at(-1) ?? '', {
      lastModified: modified,
    });
    Object.defineProperty(made, 'webkitRelativePath', { value: path });
    return made;
  };

  it('are found by name and size, and the works are on them', async () => {
    const stop = startWorksFollowing();
    put(there, 'a');
    put(there, 'b');
    put(there, 'c');
    await carry(there, here);
    const done = await findPhotosIn([
      file('disk/2026/A.jpg', 'a.jpg'),
      // Another photo of that name.
      file('disk/b.jpg', 'another b'),
      file('disk/else.jpg', 'c.jpg'),
    ]);
    expect(done).toEqual({ found: 1, left: 2, unkept: false });
    expect((await recordOf(here, 'a')).source.ref).toBe('here/disk/2026/A.jpg');
    expect((await recordOf(here, 'b')).source.ref).toBe('there/b.jpg');
    stop();
  });

  it('two of a name and size are taken only when they are one photo', async () => {
    const stop = startWorksFollowing();
    put(there, 'a');
    put(there, 'b');
    await carry(there, here);
    const done = await findPhotosIn([
      file('disk/1/a.jpg', 'a.jpg', 1),
      file('disk/2/a.jpg', 'a.jpg', 2),
      file('disk/1/b.jpg', 'b.jpg', 1),
      file('disk/2/b.jpg', 'x.jpg', 2),
    ]);
    expect(done).toMatchObject({ found: 1, left: 1 });
    stop();
  });

  it('beside a library’s file they are the very ones, whenever they were written', async () => {
    const stop = startWorksFollowing();
    put(there, 'a', { name: 'x.jpg' });
    await carry(there, here);
    const done = await findPhotosIn(
      [
        file('Photos 1/x.jpg', 'x.jpg', 99),
        file('Photos 1/2/x.jpg', 'y.jpg', 98),
      ],
      { 'there/x.jpg': 'Photos 1/2/x.jpg' },
    );
    expect(done.found).toBe(1);
    expect((await recordOf(here, 'a')).source).toMatchObject({
      ref: 'here/Photos 1/2/x.jpg',
      modified: 98,
    });
    stop();
  });
});
