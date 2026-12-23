import { DEFAULT_EXPORT, NO_INFO } from '@photo/doc';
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
