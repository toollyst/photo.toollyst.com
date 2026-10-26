import { NO_INFO } from '@photo/doc';
import type { FileStore, Platform, Settings } from '@photo/platform';
import { beforeEach, describe, expect, it } from 'vitest';

import type { WorkRecord } from '../../src/entities/work';

const { setWorksKept } = await import('../../src/features/works');
const work = await import('../../src/entities/work');
const { registerPlatform } = await import('../../src/shared/platform');

type Gate = { at: string; held: Promise<void>; release: () => void };

/**
 * Files in memory, by path. A read or a listing at `gate.at` sees the files
 * as they were when it was asked, but answers only once the gate opens: a
 * slow device, under load.
 */
function slowFiles() {
  const files = new Map<string, string>();
  const gates: Gate[] = [];
  const hold = (at: string) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const gate = { at, held, release };
    gates.push(gate);
    return gate;
  };
  const wait = async (path: string) => {
    const gate = gates.find((each) => each.at === path);
    if (!gate) return;
    gates.splice(gates.indexOf(gate), 1);
    await gate.held;
  };
  const under = (path: string) => (name: string) =>
    name === path || name.startsWith(`${path}/`);
  const store: Partial<FileStore> = {
    read: async (path) => {
      const text = files.get(path);
      await wait(path);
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
    folders: async (path) => {
      const found = [
        ...new Set(
          [...files.keys()]
            .filter((name) => name.startsWith(`${path}/`))
            .map((name) => name.slice(path.length + 1).split('/'))
            .filter((rest) => rest.length > 1)
            .map((rest) => rest[0]),
        ),
      ];
      await wait(path);
      return found;
    },
  };
  return { files, store, hold };
}

function memorySettings(): Partial<Settings> {
  const values = new Map<string, string>();
  return {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      values.set(key, value);
    },
    remove: (key) => {
      values.delete(key);
    },
  };
}

const recordOf = (id: string, updatedAt: number): WorkRecord => ({
  version: work.WORK_VERSION,
  id,
  name: `${id}.png`,
  createdAt: 1,
  updatedAt,
  width: 10,
  height: 10,
  source: { kind: 'canvas', background: null },
  editedBy: null,
  thumb: null,
  assets: [],
  linked: {},
  edited: false,
  info: NO_INFO,
  file: {},
});

/** Lets the read under way get as far as its gate. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

const ids = () => (work.useWorksStore.getState().works ?? []).map((w) => w.id);

describe('reading Recent while it changes', () => {
  let made: ReturnType<typeof slowFiles>;

  beforeEach(async () => {
    made = slowFiles();
    registerPlatform({
      files: made.store,
      settings: memorySettings(),
      photos: { forget: async () => {} },
    } as unknown as Platform);
    work.useWorksStore.setState({ works: null });
    await made.store.write?.(
      'works/a/work.json',
      JSON.stringify(recordOf('a', 100)),
    );
  });

  it('keeps a work saved while it read', async () => {
    const gate = made.hold('works');
    const load = work.loadWorks();
    await settle();
    // Saved meanwhile, after the read listed the works.
    const b = recordOf('b', 200);
    await made.store.write?.('works/b/work.json', JSON.stringify(b));
    work.putWork(b);
    gate.release();
    await load;
    expect(ids()).toEqual(['b', 'a']);
  });

  it('keeps a work changed while it read as changed', async () => {
    const gate = made.hold('works/a/work.json');
    const load = work.loadWorks();
    await settle();
    const renamed = { ...recordOf('a', 300), name: 'renamed.png' };
    await made.store.write?.('works/a/work.json', JSON.stringify(renamed));
    work.putWork(renamed);
    gate.release();
    await load;
    expect(work.useWorksStore.getState().works?.[0]?.name).toBe('renamed.png');
  });

  it('doesn’t bring back a work removed while it read', async () => {
    const gate = made.hold('works/a/work.json');
    const load = work.loadWorks();
    await settle();
    await work.removeWorkFiles('a');
    work.dropWork('a');
    gate.release();
    await load;
    expect(ids()).toEqual([]);
  });

  it('stays empty when Recent went off while it read', async () => {
    const gate = made.hold('works/a/work.json');
    const load = work.loadWorks();
    await settle();
    await setWorksKept(false);
    expect(made.files.size).toBe(0);
    gate.release();
    await load;
    expect(ids()).toEqual([]);
  });

  it('reads the device once; after that the list is kept in step', async () => {
    await work.loadWorks();
    expect(ids()).toEqual(['a']);
    // Only another window could write behind this one's back.
    await made.store.write?.(
      'works/c/work.json',
      JSON.stringify(recordOf('c', 400)),
    );
    await work.loadWorks();
    expect(ids()).toEqual(['a']);
    // Read again on purpose (a change on the device went wrong half way).
    await work.readWorksAgain();
    expect(ids()).toEqual(['c', 'a']);
  });

  it('keeps what changed while it read again', async () => {
    await work.loadWorks();
    const gate = made.hold('works/a/work.json');
    const again = work.readWorksAgain();
    await settle();
    const b = recordOf('b', 200);
    await made.store.write?.('works/b/work.json', JSON.stringify(b));
    work.putWork(b);
    await work.removeWorkFiles('a');
    work.dropWork('a');
    gate.release();
    await again;
    expect(ids()).toEqual(['b']);
  });
});
