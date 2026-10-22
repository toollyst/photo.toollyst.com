// The Node side of the desktop app's picture generator (ImageGenerator):
// stable-diffusion.cpp's server, downloaded once from its pinned release,
// and the model's files from their pinned URLs, each checked against its
// SHA-256 and kept in the app's data folder; a download that stopped goes
// on from where it was. The server starts on the first picture asked for,
// on localhost only, with the model loaded, and stays up for the time the
// person chose after its last picture (kept in the folder), so the next
// one starts at once; they see it is up and stop it in Settings. While it
// is up it holds gigabytes, and it has no key: any process on this
// computer, or a page that can reach 127.0.0.1, could use it
// (stable-diffusion.cpp's server takes no key or socket to bind).
import { type ChildProcess, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  chmod,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join, resolve, sep } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import {
  GENERATOR_KEEP_MAX,
  type GenerateRequest,
  type GeneratorFile,
  type GeneratorModel,
  type ImageGenerator,
} from '@photo/platform';

/** stable-diffusion.cpp's build for a system: a release's zip and its server. */
export type NativeRuntime = {
  /** Unique per build: where it is kept. */
  id: string;
  url: string;
  sha256: string;
  bytes: number;
  /** The server's file in the zip. */
  server: string;
};

const RELEASE =
  'https://github.com/leejet/stable-diffusion.cpp/releases/download/master-987-a77d362';

/**
 * stable-diffusion.cpp (MIT) master-987-a77d362, by system: macOS's build is
 * for Apple silicon (Metal) and needs macOS 26; Windows and Linux run on Vulkan.
 */
export const SD_CPP_RUNTIMES: Record<string, NativeRuntime> = {
  darwin: {
    id: 'sd-cpp-a77d362-macos',
    url: `${RELEASE}/sd-master-a77d362-bin-Darwin-macOS-26.6.2-arm64.zip`,
    sha256: 'e714e968a64d9a2729f1f21ac3f138c04723f51dcf04c92c665c894f8beded7c',
    bytes: 36_875_641,
    server: 'sd-server',
  },
  'win32-x64': {
    id: 'sd-cpp-a77d362-win-vulkan',
    url: `${RELEASE}/sd-master-a77d362-bin-win-vulkan-x64.zip`,
    sha256: 'a8b58fa44f2574534a61e9fa778e7fa4fede9c1e51e638e44059d43531824f07',
    bytes: 29_518_825,
    server: 'sd-server.exe',
  },
  'linux-x64': {
    id: 'sd-cpp-a77d362-linux-vulkan',
    url: `${RELEASE}/sd-master-a77d362-bin-Linux-Ubuntu-24.04-x86_64-vulkan.zip`,
    sha256: 'f65d726b226c17344774eaa38173a5e811f9ab59b12bc37d0e3f3683d0ffa1f1',
    bytes: 36_885_522,
    server: 'sd-server',
  },
};

/** This system's build, or null when stable-diffusion.cpp has none for it. */
export function runtimeFor(
  platform: string = process.platform,
  arch: string = process.arch,
  // Electron's process says the system's version; Node's doesn't.
  release: string = (
    process as { getSystemVersion?: () => string }
  ).getSystemVersion?.() ?? '',
): NativeRuntime | null {
  if (platform === 'darwin') {
    // Built for Apple silicon, macOS 26 and later.
    return arch === 'arm64' && Number.parseInt(release, 10) >= 26
      ? SD_CPP_RUNTIMES.darwin
      : null;
  }
  return SD_CPP_RUNTIMES[`${platform}-${arch}`] ?? null;
}

/** What starts the server: the build's, or a stand-in (tests). */
export type ServerCommand = {
  command: string;
  args?: string[];
  env?: Record<string, string>;
};

export type GeneratorHostOptions = {
  /** Where the runtime and the models are kept. */
  folder: string;
  /**
   * The models it runs, pinned here: a model asked for is only its id, its
   * files (where from, their SHA-256, sizes, names) always these, never
   * the window's.
   */
  models: readonly GeneratorModel[];
  /** The build to download; null where there is none (the system's message says why). */
  runtime: NativeRuntime | null;
  /** A server command in place of the build's (tests): nothing to download for it. */
  server?: ServerCommand;
  /** How long the server stays up with nothing to do, until the person chooses (5 minutes). */
  idleMs?: number;
  /** How long to wait for the server to load the model. */
  startMs?: number;
};

const FLAGS: Record<NonNullable<GeneratorFile['role']>, string> = {
  diffusion: '--diffusion-model',
  'text-encoder': '--llm',
  vae: '--vae',
};

/** The generator over the data folder; `stop()` ends its server (the app quits). */
export function createGeneratorHost(
  options: GeneratorHostOptions,
): ImageGenerator {
  const folder = resolve(options.folder);
  const keepFile = join(folder, 'keep.json');
  // The person's choice, read once from the folder.
  let keepMs: Promise<number> = readFile(keepFile, 'utf8')
    .then(
      (text) => {
        const ms = (JSON.parse(text) as { ms?: unknown }).ms;
        return keepable(ms) ? ms : null;
      },
      () => null,
    )
    .then((ms) => ms ?? options.idleMs ?? 5 * 60_000);
  const startMs = options.startMs ?? 5 * 60_000;
  /** The pinned model by the id asked for. */
  const known = ({ id }: Pick<GeneratorModel, 'id'>): GeneratorModel => {
    const model = options.models.find((each) => each.id === id);
    if (!model || !/^[\w-]+$/.test(model.id)) {
      throw new Error('Not a model this app runs.');
    }
    return model;
  };
  const modelFolder = (model: GeneratorModel) =>
    join(folder, 'models', known(model).id);
  const fileOf = (model: GeneratorModel, file: GeneratorFile) => {
    // A bare name: no folders, never `.` or `..`.
    if (!/^[\w-][\w.-]*$/.test(file.name)) throw new Error('Not a model file.');
    const path = resolve(modelFolder(model), file.name);
    if (!path.startsWith(modelFolder(model) + sep)) {
      throw new Error('Not a model file.');
    }
    return path;
  };
  const runtimeFolder = (runtime: NativeRuntime) =>
    join(folder, 'runtime', runtime.id);

  const sizeOf = (path: string) =>
    stat(path).then(
      (info) => info.size,
      () => -1,
    );

  async function hasRuntime() {
    if (options.server) return true;
    const { runtime } = options;
    return (
      !!runtime &&
      (await sizeOf(join(runtimeFolder(runtime), runtime.server))) > 0
    );
  }

  async function isKept(asked: GeneratorModel) {
    const model = known(asked);
    const sizes = await Promise.all(
      model.files.map((file) => sizeOf(fileOf(model, file))),
    );
    return (
      sizes.every((size, i) => size === model.files[i].bytes) &&
      (await hasRuntime())
    );
  }

  async function downloadRuntime(signal?: AbortSignal) {
    if (await hasRuntime()) return;
    const { runtime } = options;
    if (!runtime) {
      throw new Error(
        'Generating needs a Mac with Apple silicon on macOS 26 or later, or 64-bit Windows or Linux.',
      );
    }
    const zip = join(folder, 'runtime', `${runtime.id}.zip`);
    await fetchFile(runtime, zip, () => undefined, signal);
    const into = runtimeFolder(runtime);
    await rm(into, { recursive: true, force: true });
    await unzip(zip, into);
    await rm(zip, { force: true });
  }

  async function download(
    asked: GeneratorModel,
    onProgress: (received: number, total: number) => void,
    signal?: AbortSignal,
  ) {
    const model = known(asked);
    if (signal?.aborted) throw new Error('The download was stopped.');
    await downloadRuntime(signal);
    const total = model.files.reduce((sum, file) => sum + file.bytes, 0);
    let before = 0;
    for (const file of model.files) {
      const path = fileOf(model, file);
      if ((await sizeOf(path)) !== file.bytes) {
        await fetchFile(
          file,
          path,
          (received) => onProgress(before + received, total),
          signal,
        );
      }
      before += file.bytes;
      onProgress(before, total);
    }
  }

  // The server: one at a time, for one model.
  let running: {
    model: string;
    child: ChildProcess | null;
    url: Promise<string>;
  } | null = null;
  let idle: ReturnType<typeof setTimeout> | null = null;
  let busy = 0;

  function stop() {
    if (idle) clearTimeout(idle);
    idle = null;
    running?.child?.kill();
    running = null;
  }

  /** Nothing to do: down after the time kept, or at once. */
  async function rest() {
    const ms = await keepMs;
    if (busy || !running) return;
    if (idle) clearTimeout(idle);
    idle = ms > 0 ? setTimeout(stop, ms) : null;
    if (!ms) stop();
  }

  function serverFor(model: GeneratorModel): Promise<string> {
    if (running?.model === model.id) return running.url;
    stop();
    const command = options.server ?? {
      command: options.runtime
        ? join(runtimeFolder(options.runtime), options.runtime.server)
        : '',
    };
    const files = model.files.flatMap((file) =>
      file.role ? [FLAGS[file.role], fileOf(model, file)] : [],
    );
    const now: NonNullable<typeof running> = {
      model: model.id,
      child: null,
      url: Promise.resolve(''),
    };
    now.url = (async () => {
      const port = await freePort();
      const child = spawn(
        command.command,
        [
          ...(command.args ?? []),
          ...files,
          '--listen-ip',
          '127.0.0.1',
          '--listen-port',
          String(port),
        ],
        {
          cwd: dirname(command.command),
          env: { ...process.env, ...command.env },
          stdio: ['ignore', 'ignore', 'pipe'],
          windowsHide: true,
        },
      );
      now.child = child;
      // Stopped while it was starting.
      if (running !== now) child.kill();
      let said = '';
      child.stderr?.on('data', (chunk: Buffer) => {
        said = (said + chunk.toString()).slice(-2000);
      });
      const ended = new Promise<never>((_, reject) => {
        child.on('error', reject);
        child.on('exit', (code) => {
          if (running === now) running = null;
          const last = said.trim().split('\n').slice(-3).join(' ');
          reject(
            new Error(`The generator stopped (${code ?? 'killed'}). ${last}`),
          );
        });
      });
      const base = `http://127.0.0.1:${port}`;
      const ready = (async () => {
        const until = Date.now() + startMs;
        while (Date.now() < until && child.exitCode === null) {
          const answer = await fetch(`${base}/sdcpp/v1/capabilities`).catch(
            () => null,
          );
          if (answer?.ok) return base;
          await wait(300);
        }
        child.kill();
        throw new Error('The generator did not start in time.');
      })();
      return Promise.race([ready, ended]);
    })();
    now.url.catch(() => {
      if (running === now) stop();
    });
    running = now;
    return now.url;
  }

  async function generate(
    request: GenerateRequest,
    onProgress?: (done: number, total: number) => void,
    signal?: AbortSignal,
  ): Promise<Uint8Array[]> {
    const model = known(request.model);
    checkRequest(request);
    if (!(await isKept(model))) {
      throw new Error('The model is not on this device. Download it first.');
    }
    busy++;
    if (idle) clearTimeout(idle);
    try {
      const base = await serverFor(model);
      const made: Uint8Array[] = [];
      const steps = 4;
      const base64 = (png: Uint8Array) => Buffer.from(png).toString('base64');
      // A mask over the picture: the job starts from the picture and keeps
      // it outside the mask (white: remade whole), so only the selection
      // changes; the picture is still a reference for what is made to fit.
      const masked =
        request.image && request.mask
          ? {
              init_image: base64(request.image),
              mask_image: base64(request.mask),
              strength: 1,
            }
          : {};
      for (let index = 0; index < request.count; index++) {
        made.push(
          await job(
            base,
            {
              prompt: request.prompt,
              width: request.width,
              height: request.height,
              seed: request.seed + index,
              batch_count: 1,
              ref_images: [
                ...(request.image ? [request.image] : []),
                ...(request.references ?? []),
              ].map(base64),
              ...masked,
              sample_params: {
                sample_steps: steps,
                guidance: { txt_cfg: 1 },
              },
              preview: 'proj',
              preview_interval: 1,
              output_format: 'png',
            },
            (step) => onProgress?.(index * steps + step, request.count * steps),
            signal,
          ),
        );
      }
      return made;
    } finally {
      busy--;
      if (!busy) await rest();
    }
  }

  return {
    isKept,
    download,
    async remove(asked) {
      const model = known(asked);
      if (running?.model === model.id) stop();
      await rm(modelFolder(model), { recursive: true, force: true });
      const left = await readdir(join(folder, 'models')).catch(() => []);
      if (!left.length) {
        await rm(join(folder, 'runtime'), { recursive: true, force: true });
      }
    },
    generate,
    status: async () => ({ running: running !== null, keepMs: await keepMs }),
    async keepFor(ms) {
      if (!keepable(ms)) throw new Error('Not a time the generator keeps.');
      keepMs = Promise.resolve(ms);
      await mkdir(folder, { recursive: true });
      await writeFile(keepFile, JSON.stringify({ ms }));
      if (!busy) await rest();
    },
    stop: async () => stop(),
  };
}

const keepable = (ms: unknown): ms is number =>
  Number.isInteger(ms) &&
  (ms as number) >= 0 &&
  (ms as number) <= GENERATOR_KEEP_MAX;

/** What a request may ask (it comes from the window): sizes the model makes, a few variations. */
function checkRequest(request: GenerateRequest) {
  const side = (n: unknown) =>
    Number.isInteger(n) && (n as number) >= 16 && (n as number) <= 2048;
  const picture = (png: unknown) =>
    png === undefined ||
    (png instanceof Uint8Array && png.length <= 64 * 1024 * 1024);
  if (
    typeof request.prompt !== 'string' ||
    request.prompt.length > 2000 ||
    !side(request.width) ||
    !side(request.height) ||
    !Number.isInteger(request.seed) ||
    !Number.isInteger(request.count) ||
    request.count < 1 ||
    request.count > 4 ||
    !picture(request.image) ||
    !picture(request.mask) ||
    (request.references ?? []).length > 4 ||
    !(request.references ?? []).every(picture)
  ) {
    throw new Error('Not a picture this app makes.');
  }
}

/** A job on the server: submitted, followed step by step, its picture. */
async function job(
  base: string,
  body: Record<string, unknown>,
  onStep: (step: number) => void,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const submitted = await fetch(`${base}/sdcpp/v1/img_gen`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!submitted.ok) {
    throw new Error(`The generator said no: ${await submitted.text()}`);
  }
  const { id } = (await submitted.json()) as { id: string };
  const cancel = () =>
    void fetch(`${base}/sdcpp/v1/jobs/${id}/cancel`, { method: 'POST' }).catch(
      () => undefined,
    );
  signal?.addEventListener('abort', cancel);
  try {
    for (;;) {
      if (signal?.aborted) throw new Error('Generating was stopped.');
      const now = (await (
        await fetch(`${base}/sdcpp/v1/jobs/${id}`)
      ).json()) as {
        status: string;
        preview?: { step?: number } | null;
        result?: { images?: { b64_json: string }[] } | null;
        error?: { message?: string } | null;
      };
      if (now.status === 'completed') {
        const [image] = now.result?.images ?? [];
        if (!image) throw new Error('The generator made nothing.');
        return new Uint8Array(Buffer.from(image.b64_json, 'base64'));
      }
      if (now.status === 'failed' || now.status === 'cancelled') {
        throw new Error(now.error?.message ?? `Generating ${now.status}.`);
      }
      if (now.preview?.step) onStep(now.preview.step);
      await wait(400);
    }
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer();
    server.on('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() =>
        typeof address === 'object' && address
          ? done(address.port)
          : fail(new Error('No free port.')),
      );
    });
  });
}

/**
 * Downloads a pinned file to `path`: on from a part already here (a range
 * request), its SHA-256 checked before it takes its name.
 */
async function fetchFile(
  file: { url: string; sha256: string; bytes: number },
  path: string,
  onProgress: (received: number) => void,
  signal?: AbortSignal,
) {
  await mkdir(dirname(path), { recursive: true });
  const part = `${path}.part`;
  const hash = createHash('sha256');
  let have = Math.max(
    0,
    await stat(part).then(
      (info) => info.size,
      () => 0,
    ),
  );
  if (have > file.bytes) {
    await rm(part, { force: true });
    have = 0;
  }
  // What came before counts in the hash.
  if (have) {
    for await (const chunk of createReadStream(part)) hash.update(chunk);
  }
  if (have < file.bytes) {
    const answer = await fetch(file.url, {
      signal,
      headers: have ? { Range: `bytes=${have}-` } : {},
    });
    if (!answer.ok || !answer.body) {
      throw new Error(`The download failed (${answer.status}).`);
    }
    // A server that ignores the range sends it all again.
    if (have && answer.status !== 206) {
      await answer.body.cancel();
      await rm(part, { force: true });
      return fetchFile(file, path, onProgress, signal);
    }
    const out = await open(part, 'a');
    try {
      const reader = answer.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        hash.update(value);
        await out.write(value);
        have += value.length;
        onProgress(have);
      }
    } finally {
      await out.close();
    }
  }
  const sum = hash.digest('hex');
  if (have !== file.bytes || sum !== file.sha256) {
    await rm(part, { force: true });
    throw new Error('The download was not the file it should be.');
  }
  await rename(part, path);
}

/** Every file of a zip (stored or deflated), written under `into`. */
export async function unzip(zip: string, into: string) {
  const bytes = await readFile(zip);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  // The end of central directory record, read from the end.
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Not a zip file.');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const root = resolve(into);
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('A bad zip.');
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = bytes.subarray(at + 46, at + 46 + nameLength).toString();
    at += 46 + nameLength + extra + comment;
    const path = resolve(root, name);
    if (!path.startsWith(root + sep)) throw new Error('A bad zip entry.');
    if (name.endsWith('/')) {
      await mkdir(path, { recursive: true });
      continue;
    }
    const start =
      local +
      30 +
      view.getUint16(local + 26, true) +
      view.getUint16(local + 28, true);
    const packed = bytes.subarray(start, start + size);
    const data =
      method === 0
        ? packed
        : method === 8
          ? inflateRawSync(packed)
          : (() => {
              throw new Error('A zip entry packed in an unknown way.');
            })();
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
    // Executables and their libraries run from here.
    await chmod(path, 0o755);
  }
}
