import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';

import type { GeneratorModel } from '@photo/platform';
import { imageGeneratorContract } from '@photo/platform/contract';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  createGeneratorHost,
  type NativeRuntime,
  runtimeFor,
  SD_CPP_RUNTIMES,
} from '../main';

// The generator's Node side against a server standing in for the CDN: the
// model's files and a release zip whose "server" is a stand-in script with
// the same API (testing/sd-server.mjs).

const sha = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

/** A zip of these files, deflated, as a release's. */
function zipOf(files: Record<string, Uint8Array>): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const packed = deflateRawSync(data);
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, packed);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, end]));
}

const served = new Map<string, Uint8Array>();
const ranges: string[] = [];
let server: Server;
let base = '';

beforeAll(async () => {
  server = createServer((request, response) => {
    const body = served.get(request.url ?? '');
    if (!body) {
      response.writeHead(404).end();
      return;
    }
    const range = /bytes=(\d+)-/.exec(request.headers.range ?? '');
    if (range) {
      ranges.push(request.url ?? '');
      response.writeHead(206).end(body.subarray(Number(range[1])));
      return;
    }
    response.writeHead(200).end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The model's files on the stand-in CDN, and the release with the stand-in server. */
function setUp(name: string) {
  const file = (role: 'diffusion' | 'text-encoder' | 'vae', text: string) => {
    const bytes = new TextEncoder().encode(text.repeat(1000));
    served.set(`/${name}/${role}`, bytes);
    return {
      name: `${role}.gguf`,
      url: `${base}/${name}/${role}`,
      sha256: sha(bytes),
      bytes: bytes.length,
      role,
    };
  };
  const model: GeneratorModel = {
    id: `${name}-1`,
    files: [
      file('diffusion', 'weights '),
      file('text-encoder', 'words '),
      file('vae', 'pixels '),
    ],
  };
  const zip = zipOf({
    'sd-server': readFileSync(join(__dirname, '../testing/sd-server.mjs')),
    'stable-diffusion.cpp.txt': new TextEncoder().encode('MIT'),
  });
  served.set(`/${name}/runtime.zip`, zip);
  const runtime: NativeRuntime = {
    id: `${name}-runtime`,
    url: `${base}/${name}/runtime.zip`,
    sha256: sha(zip),
    bytes: zip.length,
    server: 'sd-server',
  };
  const folder = mkdtempSync(join(tmpdir(), 'photo-generator-'));
  return { model, runtime, folder };
}

let made = 0;
imageGeneratorContract('desktop', () => {
  const { model, runtime, folder } = setUp(`contract-${made++}`);
  return {
    generator: createGeneratorHost({
      folder,
      runtime,
      models: [model],
      idleMs: 200,
    }),
    model,
    picture: { png: PNG, width: 16, height: 16 },
  };
});

describe('the desktop generator', () => {
  it('goes on with a download that stopped, and checks what it got', async () => {
    const { model, runtime, folder } = setUp('resume');
    const [first] = model.files;
    const path = join(folder, 'models', model.id, first.name);
    await mkdir(join(folder, 'models', model.id), { recursive: true });
    const whole = served.get(`/resume/diffusion`) as Uint8Array;
    await writeFile(`${path}.part`, whole.subarray(0, 1234));
    const host = createGeneratorHost({ folder, runtime, models: [model] });
    await host.download(model, () => undefined);
    expect(ranges).toContain('/resume/diffusion');
    expect(new Uint8Array(await readFile(path))).toEqual(whole);
    expect(await host.isKept(model)).toBe(true);
  });

  it('keeps nothing that is not the file pinned', async () => {
    const { model, runtime, folder } = setUp('wrong');
    const bad = {
      ...model,
      files: [{ ...model.files[0], sha256: '0'.repeat(64) }],
    };
    const host = createGeneratorHost({ folder, runtime, models: [bad] });
    await expect(host.download(bad, () => undefined)).rejects.toThrow(
      'not the file it should be',
    );
    expect(await host.isKept(bad)).toBe(false);
  });

  it('runs the server with each file as what it is, step by step, and stops it when idle', async () => {
    const { model, runtime, folder } = setUp('steps');
    const log = join(folder, 'requests.log');
    process.env.SD_STAND_IN_LOG = log;
    const host = createGeneratorHost({
      folder,
      runtime,
      models: [model],
      idleMs: 100,
    });
    await host.download(model, () => undefined);
    const steps: string[] = [];
    const made = await host.generate(
      {
        model,
        prompt: 'a kite',
        width: 512,
        height: 512,
        image: PNG,
        seed: 7,
        count: 2,
      },
      (done, total) => steps.push(`${done}/${total}`),
    );
    expect(made).toEqual([PNG, PNG]);
    expect(steps).toEqual(['1/8', '2/8', '5/8', '6/8']);
    const asked = (await readFile(log, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(asked.map((body) => body.seed)).toEqual([7, 8]);
    expect(asked[0]).toMatchObject({
      prompt: 'a kite',
      ref_images: 1,
      sample_params: { sample_steps: 4, guidance: { txt_cfg: 1 } },
    });
    // Without a picture: made from the words alone.
    const [red] = await host.generate({
      model,
      prompt: 'red',
      width: 64,
      height: 64,
      seed: 1,
      count: 1,
    });
    expect([...red.slice(0, 4)]).toEqual([...PNG.slice(0, 4)]);
    host.stop();
    delete process.env.SD_STAND_IN_LOG;
  });

  it('remakes only the masked part: the picture starts the job, the mask says where', async () => {
    const { model, runtime, folder } = setUp('mask');
    const log = join(folder, 'requests.log');
    process.env.SD_STAND_IN_LOG = log;
    const host = createGeneratorHost({ folder, runtime, models: [model] });
    await host.download(model, () => undefined);
    const mask = Uint8Array.from([...PNG, 1]);
    await host.generate({
      model,
      prompt: 'a kite',
      width: 512,
      height: 512,
      image: PNG,
      mask,
      seed: 7,
      count: 1,
    });
    const [asked] = (await readFile(log, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(asked).toMatchObject({
      init_image: Buffer.from(PNG).toString('base64'),
      mask_image: Buffer.from(mask).toString('base64'),
      strength: 1,
      ref_images: 1,
    });
    host.stop();
    delete process.env.SD_STAND_IN_LOG;
  });

  it('keeps the time the person chose for the next time the app runs', async () => {
    const { model, runtime, folder } = setUp('keep');
    const first = createGeneratorHost({ folder, runtime, models: [model] });
    expect(await first.status()).toEqual({ running: false, keepMs: 300_000 });
    await first.keepFor(15 * 60_000);
    const next = createGeneratorHost({ folder, runtime, models: [model] });
    expect((await next.status()).keepMs).toBe(15 * 60_000);
  });

  it('says why where there is no build for the system', async () => {
    const { model, folder } = setUp('none');
    const host = createGeneratorHost({
      folder,
      runtime: null,
      models: [model],
    });
    await expect(host.download(model, () => undefined)).rejects.toThrow(
      'macOS 26',
    );
    // An Intel Mac has none: the build is for Apple silicon.
    expect(runtimeFor('darwin', 'x64', '26.1')).toBeNull();
    expect(runtimeFor('darwin', 'arm64', '25.6')).toBeNull();
    expect(runtimeFor('darwin', 'arm64', '26.1')).toBe(SD_CPP_RUNTIMES.darwin);
  });

  it('runs only its own models, whatever the window says of their files', async () => {
    const { model, runtime, folder } = setUp('pinned');
    const host = createGeneratorHost({ folder, runtime, models: [model] });
    // The same id with files from elsewhere: its own files are fetched.
    const elsewhere: GeneratorModel = {
      id: model.id,
      files: model.files.map((file) => ({
        ...file,
        url: `${base}/nowhere`,
        sha256: '0'.repeat(64),
      })),
    };
    await host.download(elsewhere, () => undefined);
    expect(await host.isKept(model)).toBe(true);
    // Ids it does not run, out of its folder or not: never touched.
    for (const id of ['..', '.', 'other-1', '../runtime', 'a/b']) {
      const asked = { id, files: model.files };
      await expect(host.download(asked, () => undefined)).rejects.toThrow(
        'Not a model this app runs.',
      );
      await expect(host.remove(asked)).rejects.toThrow(
        'Not a model this app runs.',
      );
      await expect(host.isKept(asked)).rejects.toThrow(
        'Not a model this app runs.',
      );
    }
    expect(await host.isKept(model)).toBe(true);
    // Nor a picture larger, or more of them, than it makes.
    for (const odd of [
      { width: 1_000_000, count: 1 },
      { width: 512, count: 99 },
    ]) {
      await expect(
        host.generate({ model, prompt: 'x', height: 512, seed: 1, ...odd }),
      ).rejects.toThrow('Not a picture this app makes.');
    }
    host.stop();
  });

  it('keeps a pinned model’s files to bare names in its folder', async () => {
    const { model, runtime, folder } = setUp('names');
    for (const name of ['../sd-server', 'runtime/x/sd-server', '..', '.x']) {
      const odd = { ...model, files: [{ ...model.files[0], name }] };
      const host = createGeneratorHost({ folder, runtime, models: [odd] });
      await expect(host.download(odd, () => undefined)).rejects.toThrow(
        'Not a model file.',
      );
    }
  });
});
