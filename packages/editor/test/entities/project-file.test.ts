import {
  BOARD_TOOL,
  DOCUMENT_VERSION,
  NO_INFO,
  type PhotoDocument,
  snapshotLayers,
  takeSnapshot,
} from '@photo/doc';
import { FLOAT_TIFF_TYPE, readFloatTiff, writeFloatTiff } from '@photo/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  isProjectFile,
  PROJECT_TYPE,
  PROJECT_VERSION,
  packProject,
  projectName,
  unpackProject,
} from '../../src/entities/photo/lib/project-format';
import { createZip, readZip } from '../../src/shared/lib/zip';
import { noStreams } from '../file-workers';

// A deflated file is inflated by the engine's file workers, never on the
// window: here its streams throw where a test says.
vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  const { fileWorkers } = await import('../file-workers');
  return { ...engine, renderEngine: fileWorkers() };
});

afterEach(() => vi.unstubAllGlobals());

const DOCUMENT: PhotoDocument = {
  steps: [
    {
      id: 'board',
      toolId: BOARD_TOOL,
      values: {},
      enabled: true,
      groupId: 'layer',
    },
    {
      id: 'pixels',
      toolId: 'layer:bitmap',
      values: {
        asset: 'asset-1',
        placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
      },
      enabled: true,
      groupId: 'layer',
    },
    {
      id: 'text',
      toolId: 'layer:text',
      values: { text: 'Hello' },
      enabled: false,
    },
  ],
  groups: {
    layer: { id: 'layer', name: 'Merged', enabled: true, board: true },
  },
  selection: { kind: 'step', stepId: 'pixels' },
};

const project = () => ({
  name: 'beach.jpg',
  createdAt: 1,
  updatedAt: 2,
  source: {
    blob: new Blob(['jpeg bytes'], { type: 'image/jpeg' }),
    width: 40,
    height: 30,
  },
  document: DOCUMENT,
  assets: new Map([
    ['asset-1', new Blob(['png bytes'], { type: 'image/png' })],
    // Not drawn by any layer: left out.
    ['asset-2', new Blob(['unused'], { type: 'image/png' })],
  ]),
});

describe('zip', () => {
  it('reads back what it writes, by name', async () => {
    const zip = await createZip([
      { name: 'a.txt', blob: new Blob(['first']) },
      { name: 'folder/b.txt', blob: new Blob(['second, longer']) },
    ]);
    const files = await readZip(zip);
    expect([...files.keys()]).toEqual(['a.txt', 'folder/b.txt']);
    expect(await files.get('folder/b.txt')?.text()).toBe('second, longer');
  });

  it('reads deflated files, as other apps write them', async () => {
    // A stored entry rewritten as deflated: data, both headers, the end.
    const data = new TextEncoder().encode('deflated text '.repeat(20));
    const packed = new Uint8Array(
      await new Response(
        new Blob([data])
          .stream()
          .pipeThrough(new CompressionStream('deflate-raw')),
      ).arrayBuffer(),
    );
    const zip = new Uint8Array(
      await (
        await createZip([{ name: 'x.txt', blob: new Blob([data]) }])
      ).arrayBuffer(),
    );
    const view = new DataView(zip.buffer);
    const nameLength = view.getUint16(26, true);
    const start = 30 + nameLength;
    const rest = zip.slice(start + data.length);
    const out = new Uint8Array(start + packed.length + rest.length);
    out.set(zip.slice(0, start));
    out.set(packed, start);
    out.set(rest, start + packed.length);
    const outView = new DataView(out.buffer);
    outView.setUint16(8, 8, true);
    outView.setUint32(18, packed.length, true);
    const central = start + packed.length;
    outView.setUint16(central + 10, 8, true);
    outView.setUint32(central + 20, packed.length, true);
    const end = out.length - 22;
    outView.setUint32(end + 16, central, true);
    noStreams();
    const files = await readZip(new Blob([out]));
    expect(await files.get('x.txt')?.text()).toBe('deflated text '.repeat(20));
  });

  it('refuses what is not a zip, and damaged files', async () => {
    await expect(readZip(new Blob(['not a zip at all']))).rejects.toThrow(
      /not a ZIP/,
    );
    const zip = new Uint8Array(
      await (
        await createZip([{ name: 'a.txt', blob: new Blob(['first']) }])
      ).arrayBuffer(),
    );
    zip[30 + 'a.txt'.length] ^= 0xff;
    await expect(readZip(new Blob([zip]))).rejects.toThrow(/damaged/);
  });
});

describe('project files', () => {
  it('keep a photo’s name as long as it is (RT-139; was cut at 120)', async () => {
    noStreams();
    const name = `${'a long name '.repeat(30)}.jpg`;
    const read = await unpackProject(await packProject({ ...project(), name }));
    expect(read.name).toBe(name);
  });

  it('give back the photo, every layer and the pixels its layers draw', async () => {
    // Saved and opened with no Deflate on the window.
    noStreams();
    const file = await packProject(project());
    expect(file.type).toBe(PROJECT_TYPE);
    const read = await unpackProject(file);
    expect(read.name).toBe('beach.jpg');
    expect(read.document).toEqual(DOCUMENT);
    expect(read.source).toMatchObject({ width: 40, height: 30 });
    expect(read.source.blob.type).toBe('image/jpeg');
    expect(await read.source.blob.text()).toBe('jpeg bytes');
    expect([...read.assets.keys()]).toEqual(['asset-1']);
    expect(await read.assets.get('asset-1')?.text()).toBe('png bytes');
  });

  it('give back filters as they were, a center moved on the photo too', async () => {
    const step = (
      id: string,
      kind: string,
      values: Record<string, unknown>,
    ) => ({
      id,
      toolId: `layer:${kind}`,
      values,
      enabled: true,
    });
    const document: PhotoDocument = {
      steps: [
        step('glass', 'gallery', { effect: 'stained-glass', size: 24 }),
        step('pinch', 'distort', {
          method: 'pinch',
          centerX: 12.34,
          centerY: 80,
        }),
        step('spot', 'lighting', { light: 'spot', x: 5, y: 6, toX: 70 }),
      ],
      groups: {},
      selection: { kind: 'step', stepId: 'pinch' },
    };
    const read = await unpackProject(
      await packProject({ ...project(), document }),
    );
    expect(read.document).toEqual(document);
  });

  it('keep what the person said about the photo, and its snapshots with their pixels', async () => {
    const info = {
      ...NO_INFO,
      rating: 5,
      flag: 'pick' as const,
      keywords: ['beach'],
      copyright: '© 2026',
    };
    // asset-2 is drawn only by the older snapshot: it goes in too.
    const before: PhotoDocument = {
      ...DOCUMENT,
      steps: DOCUMENT.steps.map((step) =>
        step.id === 'pixels'
          ? { ...step, values: { ...step.values, asset: 'asset-2' } }
          : step,
      ),
    };
    const snapshots = takeSnapshot(
      takeSnapshot([], before, 'Before', 7, 'snap-1'),
      DOCUMENT,
      'After',
      8,
      'snap-2',
    );
    const read = await unpackProject(
      await packProject({
        ...project(),
        document: { ...DOCUMENT, steps: [DOCUMENT.steps[2]] },
        snapshots,
        info,
      }),
    );
    expect(read.info).toEqual(info);
    expect(read.snapshots?.map((each) => each.name)).toEqual([
      'Before',
      'After',
    ]);
    expect(snapshotLayers(read.snapshots ?? [], 'snap-1')).toEqual({
      steps: before.steps,
      groups: before.groups,
    });
    expect([...read.assets.keys()].sort()).toEqual(['asset-1', 'asset-2']);
    // Nothing said, no snapshots: the file leaves both out.
    const plain = await unpackProject(await packProject(project()));
    expect(plain.info).toEqual(NO_INFO);
    expect(plain.snapshots).toEqual([]);
  });

  it('say their versions, and keep the files where they are named', async () => {
    const files = await readZip(await packProject(project()));
    const manifest = JSON.parse(
      (await files.get('project.json')?.text()) ?? '',
    );
    expect(manifest).toMatchObject({
      format: 'toollyst-photo-project',
      version: PROJECT_VERSION,
      document: { version: DOCUMENT_VERSION },
      source: { file: 'source.jpg' },
      assets: { 'asset-1': { file: 'assets/asset-1.png' } },
    });
    expect([...files.keys()]).toEqual([
      'project.json',
      'source.jpg',
      'assets/asset-1.png',
    ]);
  });

  it('refuse another layout or version, and other zips', async () => {
    const files = await readZip(await packProject(project()));
    const manifest = JSON.parse(
      (await files.get('project.json')?.text()) ?? '',
    );
    const repack = (next: unknown, without?: string) =>
      createZip(
        [...files]
          .filter(([name]) => name !== without)
          .map(([name, blob]) => ({
            name,
            blob:
              name === 'project.json' ? new Blob([JSON.stringify(next)]) : blob,
          })),
      );
    await expect(
      unpackProject(
        await repack({ ...manifest, version: PROJECT_VERSION + 1 }),
      ),
    ).rejects.toThrow(/newer version/);
    await expect(
      unpackProject(
        await repack({ ...manifest, version: PROJECT_VERSION - 1 }),
      ),
    ).rejects.toThrow(/earlier version/);
    await expect(
      unpackProject(
        await repack({
          ...manifest,
          document: { ...manifest.document, version: DOCUMENT_VERSION - 1 },
        }),
      ),
    ).rejects.toThrow(/earlier version/);
    await expect(
      unpackProject(await repack(manifest, 'assets/asset-1.png')),
    ).rejects.toThrow(/damaged/);
    await expect(
      unpackProject(
        await createZip([{ name: 'a.txt', blob: new Blob(['a']) }]),
      ),
    ).rejects.toThrow(/not a project file/);
  });

  it('keep the pixels the app made as their float TIFF, byte for byte (RT-129)', async () => {
    const data = Float32Array.of(0.25, -0.5, 2, 1, Number.NaN, -0, 1e-40, 0.5);
    const tiff = await writeFloatTiff({ width: 2, height: 1, data });
    // A work's files keep no type: the bytes say what it is.
    const untyped = new Blob([tiff]);
    const packed = await packProject({
      ...project(),
      assets: new Map([['asset-1', untyped]]),
    });
    const files = await readZip(packed);
    expect([...files.keys()]).toContain('assets/asset-1.tif');
    expect(
      new Uint8Array(
        (await files.get('assets/asset-1.tif')?.arrayBuffer()) ?? [],
      ),
    ).toEqual(new Uint8Array(await tiff.arrayBuffer()));
    const read = await unpackProject(packed);
    const asset = read.assets.get('asset-1');
    expect(asset?.type).toBe(FLOAT_TIFF_TYPE);
    const back = await readFloatTiff(asset as Blob);
    expect(new Uint32Array(back.data.buffer)).toEqual(
      new Uint32Array(data.buffer),
    );
  });

  it('pack what pixels there are when some aren’t here (RT-74)', async () => {
    const missing = { ...project(), assets: new Map() };
    const read = await unpackProject(await packProject(missing));
    expect(read.document).toEqual(DOCUMENT);
    expect([...read.assets.keys()]).toEqual([]);
  });

  it('are named for the photo and known by their name', () => {
    expect(projectName('beach.jpg')).toBe('beach.toollyst');
    expect(projectName('notes')).toBe('notes.toollyst');
    expect(isProjectFile(new File([''], 'Trip.TOOLLYST'))).toBe(true);
    expect(isProjectFile(new File([''], 'trip.zip'))).toBe(false);
  });
});

describe('the disk a project needs (RT-130)', () => {
  it('opens when what it unpacks fits the room on the disk', async () => {
    const file = await packProject(project());
    const read = await unpackProject(file, 1024 ** 2);
    expect(read.document).toEqual(DOCUMENT);
  });

  it('says there isn’t room, before unpacking, when it would not fit', async () => {
    const file = await packProject(project());
    await expect(unpackProject(file, 10)).rejects.toThrow(
      'There isn’t room on the disk to open this project.',
    );
    // What it can't do without may take a little even so.
    const read = await unpackProject(file, 10, 1024 ** 2);
    expect(read.document).toEqual(DOCUMENT);
  });

  it('opens without what models drew when only that has no room: it is drawn again (S-14)', async () => {
    const step = DOCUMENT.steps[0].id;
    const file = await packProject({
      ...project(),
      answers: {
        document: { [step]: { full: 'denoise-full', copy: 'denoise-copy' } },
        snapshots: {},
      },
      drawn: new Map([
        ['denoise-full', new Blob([new Uint8Array(5 * 1024 ** 2)])],
        ['denoise-copy', new Blob(['a small one'])],
      ]),
    });
    const all = await unpackProject(file, 6 * 1024 ** 2);
    expect([...(all.drawn?.keys() ?? [])]).toEqual([
      'denoise-full',
      'denoise-copy',
    ]);
    const read = await unpackProject(file, 1024 ** 2);
    expect(read.document).toEqual(DOCUMENT);
    expect([...read.assets.keys()]).toEqual(['asset-1']);
    // What there is room for comes all the same.
    expect([...(read.drawn?.keys() ?? [])]).toEqual(['denoise-copy']);
  });

  it('leaves out only the large ones, whatever their order in the file (S-36)', async () => {
    const step = DOCUMENT.steps[0].id;
    const answer = (key: string, ask: string) => ({
      key,
      ask,
      size: 'full' as const,
      on: [10, 10] as [number, number],
      look: { saw: 'under' as const },
    });
    const MB = 1024 ** 2;
    const sizes: [string, number][] = [
      ['upscale-1', 5 * MB],
      ['denoise-1', 3 * MB],
      ['sky-1', MB],
      ['subject-1', 2 * MB],
    ];
    const file = await packProject({
      ...project(),
      answers: {
        document: { [step]: { more: sizes.map(([key]) => answer(key, key)) } },
        snapshots: {},
      },
      drawn: new Map(
        sizes.map(([key, size]) => [key, new Blob([new Uint8Array(size)])]),
      ),
    });
    const read = await unpackProject(file, 6.5 * MB);
    expect([...(read.drawn?.keys() ?? [])].sort()).toEqual([
      'denoise-1',
      'sky-1',
      'subject-1',
    ]);
  });
});
