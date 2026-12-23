import { DEFAULT_EXPORT, NO_INFO } from '@photo/doc';
import { densityOf } from '@photo/engine';
import { FileNotSaved, type Platform } from '@photo/platform';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * What is said once a file is saved, and not before (E-06): a save the
 * person cancels is no failure (the files made are given, nothing is
 * said), one that can't be written says why, and what the file layer said
 * of a file asked for at a bit depth (a BigTIFF) reaches whoever asked.
 */

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const NOTE = 'The file is over 4 GB, so it is saved as a BigTIFF.';
const rendered = vi.hoisted(() => ({ files: [] as unknown[] }));
vi.mock('../../src/entities/photo/lib/render-steps', async (original) => ({
  ...(await original<object>()),
  renderStepsFiles: async () => rendered.files,
  renderDocumentFiles: async () => rendered.files,
}));

const toasts = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('@photo/ui/components/toast', () => ({
  toast: {
    add: (toast: object) => {
      toasts.push({ ...toast });
      return String(toasts.length - 1);
    },
    update: (id: string, toast: object) => {
      Object.assign(toasts[Number(id)], toast);
    },
    close: (id: string) => {
      toasts[Number(id)].closed = true;
    },
  },
}));

const { failureSaid, usePhotoStore } = await import('../../src/entities/photo');
const { useKeywordListStore } = await import('../../src/entities/work');
const { downloadPhotos, exportedFile } = await import(
  '../../src/features/download-image'
);
const { exportEntries } = await import(
  '../../src/features/download-image/lib/export-photos'
);
const { registerPlatform } = await import('../../src/shared/platform');

useKeywordListStore.setState({ list: [] });

/** What the next save does. */
let save: () => Promise<boolean>;
let during: unknown;

const TIFF = new Blob([new Uint8Array(10)], { type: 'image/tiff' });
const FILE = { blob: TIFF, width: 1, height: 1, note: NOTE };

beforeEach(() => {
  toasts.length = 0;
  rendered.files = [FILE];
  registerPlatform({
    settings: { get: () => null, set: () => {}, remove: () => {} },
    files: { read: async () => null },
    saver: {
      save: () => {
        during = toasts[0]?.type;
        return save();
      },
    },
  } as unknown as Platform);
  usePhotoStore.setState({
    photos: {
      a: {
        id: 'a',
        name: 'a.png',
        source: {
          blob: new Blob([], { type: 'image/png' }),
          width: 1,
          height: 1,
          type: 'image/png',
        },
        steps: [],
        groups: {},
        selection: { kind: 'output' },
        info: NO_INFO,
      },
    },
    results: { a: { steps: {}, output: null } },
  } as never);
});

describe('photos exported and saved', () => {
  it('says so only once the file is saved, with what is not as asked', async () => {
    save = async () => true;
    const made = await downloadPhotos(['a'], DEFAULT_EXPORT);
    expect(made?.saved).toBe(true);
    expect(during).toBe('loading');
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toMatchObject({
      type: 'info',
      title: '1 file exported',
      description: NOTE,
    });
  });

  it('gives the files and says nothing when the person cancels', async () => {
    save = async () => false;
    const made = await downloadPhotos(['a'], DEFAULT_EXPORT);
    expect(made?.saved).toBe(false);
    expect(made?.files).toHaveLength(1);
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toMatchObject({ type: 'loading', closed: true });
  });

  it('says why when it can’t be written, and can be tried again', async () => {
    save = async () => {
      throw new FileNotSaved('no-room');
    };
    expect(await downloadPhotos(['a'], DEFAULT_EXPORT)).toBeNull();
    expect(toasts[0]).toMatchObject({
      type: 'error',
      description:
        'There is not enough room left on the disk. Free some space, then try again.',
    });
    save = async () => true;
    expect((await downloadPhotos(['a'], DEFAULT_EXPORT))?.saved).toBe(true);
  });
});

it('a file asked for at a bit depth says what the file layer did, once', async () => {
  const one = await exportedFile('a', 'original', null, 32);
  expect(one.smaller?.note).toBe(NOTE);
  rendered.files = [FILE, FILE];
  const two = await exportedFile('a', 'original', null, 32);
  expect(two.name).toBe('a.zip');
  expect(two.smaller?.note).toBe(NOTE);
});

const LARGE = 1024 * 1024;

/** A PNG that starts as one does, its pixels a megabyte. */
function largePng() {
  const head = new Uint8Array(41);
  head.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(head.buffer);
  view.setUint32(8, 13);
  head.set(new TextEncoder().encode('IHDR'), 12);
  view.setUint32(33, LARGE);
  head.set(new TextEncoder().encode('IDAT'), 37);
  return new Blob([head, new Uint8Array(LARGE + 4)], { type: 'image/png' });
}

/** A TIFF whose strip is a megabyte, its directory (the resolution) after it. */
function largeTiff() {
  const at = 8 + LARGE;
  const ends = new Uint8Array(2 + 3 * 12 + 4 + 16);
  const view = new DataView(ends.buffer);
  view.setUint16(0, 3, true);
  const kept = at + 42;
  for (const [i, [tag, type, value]] of [
    [282, 5, kept],
    [283, 5, kept + 8],
    [296, 3, 2],
  ].entries()) {
    view.setUint16(2 + i * 12, tag, true);
    view.setUint16(4 + i * 12, type, true);
    view.setUint32(6 + i * 12, 1, true);
    view.setUint32(10 + i * 12, value, true);
  }
  for (const [place, value] of [72, 1, 72, 1].entries()) {
    view.setUint32(42 + place * 4, value, true);
  }
  const head = new Uint8Array(8);
  head.set([0x49, 0x49, 42]);
  new DataView(head.buffer).setUint32(4, at, true);
  return new Blob([head, new Uint8Array(LARGE), ends], { type: 'image/tiff' });
}

/** Every byte read of any Blob while `run` runs. */
async function bytesRead(run: () => Promise<unknown>) {
  let bytes = 0;
  const spies = (['arrayBuffer', 'text', 'stream', 'bytes'] as const).map(
    (way) => {
      const real = Blob.prototype[way] as () => unknown;
      return vi.spyOn(Blob.prototype, way).mockImplementation(function (
        this: Blob,
      ) {
        bytes += this.size;
        return real.call(this) as never;
      });
    },
  );
  try {
    await run();
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  return bytes;
}

describe('the resolution and what was said, put in a deep file', () => {
  const files = {
    'image/png': { blob: largePng(), ppi: 240 },
    'image/tiff': { blob: largeTiff(), ppi: 240 },
    'image/x-exr': {
      blob: new Blob([new Uint8Array(LARGE)], { type: 'image/x-exr' }),
      ppi: null,
    },
  };

  for (const [type, { blob, ppi }] of Object.entries(files)) {
    const ways = {
      'one photo': async () =>
        (await exportedFile('a', 'original', null, 16)).blob,
      'one photo as it saves': async () => (await exportedFile('a')).blob,
      'several photos': async () => {
        const entries = await exportEntries(['a', 'b'], {
          ...DEFAULT_EXPORT,
          ppi: 240,
        });
        expect(entries).toHaveLength(2);
        return entries[1].blob;
      },
    };
    for (const [way, exported] of Object.entries(ways)) {
      it(`reads ${ppi ? 'only what says it' : 'nothing'}: ${type}, ${way}`, async () => {
        const { photos, results } = usePhotoStore.getState();
        const photo = {
          ...photos.a,
          source: { blob, width: 1, height: 1, type },
          info: { ...NO_INFO, title: 'Beach' },
          layout: { ppi: 240 },
        };
        usePhotoStore.setState({
          photos: { a: photo, b: { ...photo, id: 'b' } },
          results: { ...results, b: results.a },
        } as never);
        rendered.files = [{ blob, width: 1, height: 1 }];
        let made = new Blob();
        const read = await bytesRead(async () => {
          made = await exported();
        });
        if (ppi === null) {
          expect(read).toBe(0);
          expect(made).toBe(blob);
          return;
        }
        expect(read).toBeGreaterThan(0);
        expect(read).toBeLessThan(2000);
        const bytes = new Uint8Array(await made.arrayBuffer());
        expect(densityOf(bytes)).toBeCloseTo(ppi, 0);
        // The pixels all there; what was said, where the format holds it.
        expect(made.size).toBeGreaterThanOrEqual(blob.size);
        expect(new TextDecoder().decode(bytes).includes('Beach')).toBe(
          type === 'image/png',
        );
      });
    }
  }
});

it('a failure says why when it is known', () => {
  const said = (error: unknown) => failureSaid(error, 'Try again.');
  const lost = Object.assign(new Error('?'), { name: 'NotReadableError' });
  expect(said(lost)).toMatch(/room left on the disk/);
  expect(said(new FileNotSaved('not-allowed'))).toMatch(/can’t be written to/);
  expect(said(new Error('Saving the pixels stopped. Try again.'))).toMatch(
    /stopped/,
  );
  expect(said(new Error('x is undefined'))).toBe('Try again.');
});
