import { NO_INFO } from '@photo/doc';
import type { FileStore, Platform } from '@photo/platform';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { WorkRecord } from '../../src/entities/work';
import { registerPlatform } from '../../src/shared/platform';

const LIST = 'library/works.json';

/** Files in memory, by path, and which were read. */
function memoryFiles() {
  const files = new Map<string, string>();
  const reads: string[] = [];
  const under = (path: string) => (name: string) =>
    name === path || name.startsWith(`${path}/`);
  const store: Partial<FileStore> = {
    read: async (path) => {
      reads.push(path);
      const text = files.get(path);
      return text === undefined ? null : new File([text], path);
    },
    write: async (path, data) => {
      files.set(path, typeof data === 'string' ? data : await data.text());
    },
    remove: async (path) => {
      for (const name of [...files.keys()].filter(under(path))) {
        files.delete(name);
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
  return { files, reads, store };
}

const record = (id: string, name = `${id}.jpg`): WorkRecord => ({
  version: 3,
  id,
  name,
  createdAt: 1,
  updatedAt: 1,
  width: 10,
  height: 10,
  source: {
    kind: 'file',
    ref: `ref-${id}`,
    name,
    type: 'image/jpeg',
    size: 1,
    modified: 1,
  },
  editedBy: null,
  thumb: null,
  assets: ['pixels'],
  linked: {},
  edited: false,
  info: NO_INFO,
  file: {},
  answers: { document: {}, snapshots: {}, files: ['key'] } as never,
});

/** A new start of the app on the same device: nothing in memory. */
async function start() {
  vi.resetModules();
  const platform = await import('../../src/shared/platform');
  platform.registerPlatform({ files: made.store } as unknown as Platform);
  return import('../../src/entities/work');
}

const save = async (
  work: Awaited<ReturnType<typeof start>>,
  of: WorkRecord,
) => {
  await work.writeWork({ record: of, assets: new Map(), kept: [] });
  work.putWork(of);
};

let made: ReturnType<typeof memoryFiles>;

describe('the one file that lists the works', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    made = memoryFiles();
    registerPlatform({ files: made.store } as unknown as Platform);
    for (const id of ['a', 'b', 'c']) {
      made.files.set(`works/${id}/work.json`, JSON.stringify(record(id)));
    }
    return () => vi.useRealTimers();
  });

  const shown = async (work: Awaited<ReturnType<typeof start>>) =>
    (await work.loadWorks())
      .map(({ id, name }) => `${id}:${name}`)
      .sort()
      .join(' ');

  const recordReads = () =>
    made.reads.filter((path) => path.endsWith('/work.json')).length;

  /** Reads every record once, and writes the list. */
  const listed = async () => {
    const work = await start();
    await work.loadWorks();
    await vi.runAllTimersAsync();
    made.reads.length = 0;
  };

  it('is all a later start reads', async () => {
    await listed();
    const work = await start();
    expect(await shown(work)).toBe('a:a.jpg b:b.jpg c:c.jpg');
    expect(recordReads()).toBe(0);
    // What only its record had before is told of too.
    const [first] = await work.loadWorks();
    expect(first.keeps).toEqual(['assets/pixels', 'answers/key']);
    expect(first.source).toMatchObject({ ref: first.refs[0] });
    expect(await work.keptWorkRefs()).toEqual(
      new Set(['ref-a', 'ref-b', 'ref-c']),
    );
  });

  it('never stands for a work changed since, wherever the app stopped', async () => {
    await listed();
    const work = await start();
    await work.loadWorks();
    await save(work, record('a', 'renamed.jpg'));
    // It stops before the list is written again.
    const next = await start();
    expect(await shown(next)).toBe('a:renamed.jpg b:b.jpg c:c.jpg');
    expect(recordReads()).toBe(1);
  });

  it('knows of a change made before anything read it', async () => {
    await listed();
    // Opened at a work's own address: the list was never read here.
    const work = await start();
    await save(work, record('b', 'renamed.jpg'));
    expect(await shown(await start())).toBe('a:a.jpg b:renamed.jpg c:c.jpg');
  });

  it('knows of a change made while it is being written', async () => {
    await listed();
    const work = await start();
    await work.loadWorks();
    await save(work, record('a', 'first.jpg'));
    let release = () => {};
    const { write } = made.store;
    made.store.write = async (path, data) => {
      if (path === LIST) await new Promise<void>((r) => (release = r));
      await write?.(path, data);
    };
    // The list is being written with the first name …
    await vi.advanceTimersByTimeAsync(2500);
    // … while the record has the second already, and it isn't in the list yet.
    const second = record('a', 'second.jpg');
    await work.writeWork({ record: second, assets: new Map(), kept: [] });
    release();
    await vi.advanceTimersByTimeAsync(0);
    made.store.write = write;
    expect(await shown(await start())).toBe('a:second.jpg b:b.jpg c:c.jpg');
  });

  it('knows of a change made while the mark of the one before goes', async () => {
    await listed();
    const work = await start();
    await work.loadWorks();
    await save(work, record('a', 'first.jpg'));
    const { remove } = made.store;
    let saving: Promise<void> | null = null;
    made.store.remove = async (path) => {
      // The list has the first change; its mark is on its way out as the
      // second is made.
      saving ??= save(work, record('a', 'second.jpg'));
      await saving;
      await remove?.(path);
    };
    await vi.advanceTimersByTimeAsync(2500);
    await saving;
    made.store.remove = remove;
    expect(await shown(await start())).toBe('a:second.jpg b:b.jpg c:c.jpg');
  });

  it('never lists a work as it was while its first change is being written', async () => {
    // No list yet: nothing of the change is noted beside its record.
    const work = await start();
    await work.loadWorks();
    const { write } = made.store;
    let release = () => {};
    made.store.write = async (path, data) => {
      if (path === 'works/a/work.json') {
        await new Promise<void>((r) => (release = r));
      }
      await write?.(path, data);
    };
    const saving = save(work, record('a', 'renamed.jpg'));
    await vi.advanceTimersByTimeAsync(2500);
    release();
    await saving;
    // The app goes before the list is written again.
    expect(await shown(await start())).toBe('a:renamed.jpg b:b.jpg c:c.jpg');
  });

  it('leaves out a work that went and finds one that came', async () => {
    await listed();
    await made.store.remove?.('works/a');
    made.files.set('works/d/work.json', JSON.stringify(record('d')));
    expect(await shown(await start())).toBe('b:b.jpg c:c.jpg d:d.jpg');
  });

  it('loses nothing when it is damaged or another version’s', async () => {
    await listed();
    for (const text of ['{ damaged', '{"version":99,"works":[]}', '[]', '3']) {
      made.files.set(LIST, text);
      expect(await shown(await start())).toBe('a:a.jpg b:b.jpg c:c.jpg');
    }
  });

  it('is written again once changes pause, its marks gone', async () => {
    await listed();
    const work = await start();
    await work.loadWorks();
    await save(work, record('a', 'renamed.jpg'));
    const marks = () =>
      [...made.files.keys()].filter((path) =>
        path.startsWith('library/changed/'),
      );
    expect(marks()).toEqual([
      expect.stringMatching(/^library\/changed\/a~\w+\/work$/),
    ]);
    await vi.runAllTimersAsync();
    expect(marks()).toEqual([]);
    made.reads.length = 0;
    expect(await shown(await start())).toBe('a:renamed.jpg b:b.jpg c:c.jpg');
    expect(recordReads()).toBe(0);
  });
});
