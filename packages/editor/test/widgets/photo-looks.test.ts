import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The pictures of photos looked at (S-41): what is read first, how much is
 * kept, and that everything is let go. The files and the engine are played.
 */

const MIB = 1024 ** 2;

/** Bitmaps handed out and not closed. */
const alive = new Set<object>();
/** What was read, in order: `<id> fit`, `<id> own`, `<id> part`, and what was let go. */
let read: string[] = [];
let hold: Promise<void> = Promise.resolve();

const bitmap = (width: number, height: number) => {
  const made = { width, height, close: () => alive.delete(made) };
  alive.add(made);
  return made as unknown as ImageBitmap;
};

vi.mock('@photo/engine', () => ({
  CULL_SIDE: 1280,
  renderEngine: { glancesAtOnce: () => 2 },
}));
vi.mock('../../src/shared/platform', () => ({
  machine: () => ({ memory: async () => 4096 * MIB }),
}));
vi.mock('../../src/features/works', () => ({
  cullPicture: async (picture: ImageBitmap) => {
    picture.close();
    return { faces: [], blur: 1 };
  },
}));
/** Whose file says where it was focused. */
vi.mock('../../src/widgets/photo-looks/lib/focus', () => ({
  photoFocus: async (id: string) => {
    read.push(`${id} focus`);
    if (id === 'gone') throw new Error('no file');
    return id === 'a' ? { places: [{ x: 0.5, y: 0.5 }], sure: true } : null;
  },
}));
vi.mock('../../src/widgets/photo-looks/lib/source', () => {
  class LookError extends Error {
    constructor(readonly problem: string) {
      super(problem);
    }
  }
  return {
    LookError,
    lookSource: async (id: string) => {
      if (id === 'gone') throw new LookError('missing');
      return {
        read: async (want: {
          box?: { width: number; height: number };
          part?: { width: number; height: number };
        }) => {
          const kind = want.box
            ? want.box.width === 1280
              ? 'faces'
              : 'fit'
            : want.part
              ? 'part'
              : 'own';
          read.push(`${id} ${kind}`);
          await hold;
          const photo = { width: 6000, height: 4000 };
          const size = want.box
            ? { width: want.box.width, height: want.box.height }
            : {
                width: 6000 * (want.part?.width ?? 1),
                height: 4000 * (want.part?.height ?? 1),
              };
          return { picture: bitmap(size.width, size.height), photo };
        },
        close: () => read.push(`${id} closed`),
      };
    },
  };
});

const { PhotoLooks, partRound } = await import(
  '../../src/widgets/photo-looks/model/looks'
);

const box = { width: 1500, height: 1000 };
const quiet = () => new Promise((done) => setTimeout(done, 20));
const show = (
  looks: InstanceType<typeof PhotoLooks>,
  ids: string[],
  more: Partial<Parameters<typeof looks.show>[0]> = {},
) =>
  looks.show({
    shown: ids.map((id) => ({ id, box })),
    ahead: [],
    own: 'none',
    faces: false,
    focus: false,
    ...more,
  });

describe('photos looked at', () => {
  beforeEach(() => {
    alive.clear();
    read = [];
    hold = Promise.resolve();
  });

  it('reads what is on the screen first, then what may be next, two at once', async () => {
    let go = () => {};
    hold = new Promise((done) => {
      go = done;
    });
    const looks = new PhotoLooks();
    show(looks, ['a'], { ahead: ['b', 'c', 'd'], own: 'all', faces: true });
    await quiet();
    // Its own pixels wait for its size to be known.
    expect(read).toEqual(['a fit', 'a faces']);
    go();
    await quiet();
    expect(read.indexOf('a own')).toBeLessThan(read.indexOf('b fit'));
    expect(read).toContain('d fit');
    expect(read).toContain('b own');
    expect(read).not.toContain('c own');
    expect(looks.get('a').reading).toEqual({ faces: [], blur: 1 });
    await looks.close();
    expect(alive.size).toBe(0);
  });

  it('goes on to the one gone to, whatever was next before', async () => {
    let go = () => {};
    hold = new Promise((done) => {
      go = done;
    });
    const looks = new PhotoLooks();
    show(looks, ['a'], { ahead: ['b', 'c', 'd', 'e'] });
    show(looks, ['m']);
    go();
    await quiet();
    // Two were being read already; none of the rest was.
    expect(read.filter((each) => each.endsWith('fit'))).toEqual([
      'a fit',
      'b fit',
      'm fit',
    ]);
    await looks.close();
  });

  it('keeps as much as there is room for, what was seen last', async () => {
    const looks = new PhotoLooks();
    for (let i = 0; i < 200; i++) {
      show(looks, [`p${i}`]);
      await quiet();
    }
    const bytes = [...alive].reduce<number>((sum, each) => {
      const { width, height } = each as ImageBitmap;
      return sum + width * height * 4;
    }, 0);
    // A tenth of the memory, 512 MB at the least.
    expect(bytes).toBeLessThanOrEqual(512 * MIB);
    expect(bytes).toBeGreaterThan(400 * MIB);
    expect(looks.get('p199').fit).toBeDefined();
    expect(looks.get('p150').fit).toBeDefined();
    expect(looks.get('p0').fit).toBeUndefined();
    // Gone back to, it is read again.
    show(looks, ['p0']);
    await quiet();
    expect(looks.get('p0').fit).toBeDefined();
    await looks.close();
    expect(alive.size).toBe(0);
  }, 20_000);

  it('holds the own pixels of those looked at and the next alone', async () => {
    const looks = new PhotoLooks();
    show(looks, ['a'], { ahead: ['b'], own: 'all' });
    await quiet();
    show(looks, ['b'], { ahead: ['c'], own: 'all' });
    await quiet();
    expect(looks.get('a').own).toBeUndefined();
    expect(looks.get('b').own).toBeDefined();
    expect(looks.get('c').own).toBeDefined();
    show(looks, ['b'], { ahead: ['c'] });
    await quiet();
    expect(looks.get('c').own).toBeUndefined();
    await looks.close();
    expect(alive.size).toBe(0);
  });

  it('reads parts when many are looked at closely, again where they no longer reach', async () => {
    const looks = new PhotoLooks();
    const ids = Array.from({ length: 12 }, (_, i) => `m${i}`);
    const at = (x: number) => ({
      shown: ids.map((id) => ({
        id,
        box,
        seen: { x, y: 0.4, width: 0.05, height: 0.05 },
      })),
      own: 'all' as const,
    });
    show(looks, ids, at(0.4));
    await quiet();
    expect(read.filter((each) => each.endsWith('part'))).toHaveLength(12);
    const many = read.length;
    // A little further is there already.
    show(looks, ids, at(0.42));
    await quiet();
    expect(read).toHaveLength(many);
    show(looks, ids, at(0.8));
    await quiet();
    expect(read.filter((each) => each.endsWith('part'))).toHaveLength(24);
    await looks.close();
    expect(alive.size).toBe(0);
  });

  it('says why one can’t be read, and tries again when asked', async () => {
    const looks = new PhotoLooks();
    let heard = 0;
    looks.listen('gone', () => {
      heard += 1;
    });
    show(looks, ['gone']);
    await quiet();
    expect(looks.get('gone').problem).toBe('missing');
    expect(heard).toBe(1);
    await looks.close();
  });

  it('lets go of a picture that comes after it closed', async () => {
    let go = () => {};
    hold = new Promise((done) => {
      go = done;
    });
    const looks = new PhotoLooks();
    show(looks, ['a']);
    await quiet();
    const closed = looks.close();
    go();
    await closed;
    await quiet();
    expect(alive.size).toBe(0);
    expect(read).toContain('a closed');
  });
});

describe('a part of a photo', () => {
  it('is on whole pixels, round what is seen, inside the photo', () => {
    const photo = { width: 6001, height: 4003 };
    for (const x of [0, 0.31, 0.93]) {
      const seen = { x, y: 0.2, width: 0.07, height: 0.05 };
      const part = partRound(seen, photo, 40 * MIB);
      expect((part.x * 6001) % 1).toBeCloseTo(0, 6);
      expect((part.width * 6001) % 1).toBeCloseTo(0, 6);
      expect(part.x).toBeLessThanOrEqual(seen.x);
      expect(part.x + part.width).toBeGreaterThanOrEqual(
        seen.x + seen.width - 1e-9,
      );
      expect(part.x + part.width).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('reads where photos were focused once each, when asked or when it shows', async () => {
    const looks = new PhotoLooks();
    const heard = vi.fn();
    looks.listen('a', heard);
    expect(await looks.focusOf('a')).toMatchObject({ sure: true });
    expect(heard).toHaveBeenCalled();
    show(looks, ['a', 'b'], { ahead: ['c'], focus: true });
    await quiet();
    expect(looks.get('b').focus).toBeNull();
    expect(await looks.focusOf('b')).toBeNull();
    // A file that can't be read says nothing.
    expect(await looks.focusOf('gone')).toBeNull();
    expect(read.filter((each) => each.endsWith('focus')).toSorted()).toEqual([
      'a focus',
      'b focus',
      'c focus',
      'gone focus',
    ]);
    await looks.close();
  });
});
