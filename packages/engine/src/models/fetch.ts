import type { ModelEntry, ModelFile } from './catalog';

/*
 * Getting a model's file: from where the device keeps models, or downloaded
 * once, checked against its SHA-256 and kept. Whoever calls passes the
 * keeping (the editor: the platform's FileStore; tests: a Map) and fetch, so
 * the same code runs in the window, a worker and Node.
 */

/** Where model files are kept on the device. */
export type ModelKeeping = {
  read(path: string): Promise<Blob | null>;
  /** Bytes a file takes, none of it read; null when there is none. */
  size(path: string): Promise<number | null>;
  write(path: string, data: Blob): Promise<void>;
};

/** Where an item's models are kept. */
export const modelFolder = (item: string) => `models/${item}`;

/** Where a model's file is kept: under its item, id and hash, so versions sit apart. */
export const modelPath = (model: ModelEntry, file: ModelFile) =>
  `${modelFolder(model.item)}/${model.id}/${file.sha256.slice(0, 16)}/${file.name}`;

export class ModelFileError extends Error {}

const hex = (buffer: ArrayBuffer) =>
  [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

export async function sha256(bytes: Uint8Array): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
}

/** A download's parts as one file, and its SHA-256. */
export type Joined = { file: Blob; sha256: string };

/** Joins a download's parts, in order (each may be let go of once it is in). */
export async function joinParts(parts: Uint8Array[]): Promise<Joined> {
  const bytes = new Uint8Array(
    parts.reduce((sum, part) => sum + part.length, 0),
  );
  let offset = 0;
  for (const part of parts.splice(0)) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return { file: new Blob([bytes]), sha256: await sha256(bytes) };
}

/** A response's body in the parts it came in, telling how much has come. */
async function partsOf(
  response: Response,
  total: number,
  onProgress?: (received: number, total: number) => void,
): Promise<Uint8Array[]> {
  if (!response.body) return [new Uint8Array(await response.arrayBuffer())];
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return parts;
    parts.push(value);
    received += value.length;
    onProgress?.(received, total);
  }
}

/**
 * A model's file: kept on the device, or downloaded, checked and kept
 * (`kept` false when that failed, a full disk say: it is still given, for
 * this time only). Never read into the window's memory: whoever runs it
 * reads it. Throws a ModelFileError when the download fails or its hash is
 * not the pinned one, and the signal's reason when it is stopped, even
 * after the last bytes came: nothing is kept then.
 */
export async function modelFile(
  model: ModelEntry,
  file: ModelFile,
  options: {
    keeping?: ModelKeeping | null;
    fetch?: typeof fetch;
    signal?: AbortSignal;
    onProgress?: (received: number, total: number) => void;
    /** Joins what came, handed over, and tells its SHA-256: elsewhere, for a thread that can't wait for it. */
    join?: (parts: Uint8Array[]) => Promise<Joined>;
  } = {},
): Promise<{ file: Blob; kept: boolean }> {
  const { keeping } = options;
  const path = modelPath(model, file);
  if ((await keeping?.size(path).catch(() => null)) === file.bytes) {
    const kept = await keeping?.read(path).catch(() => null);
    if (kept?.size === file.bytes) return { file: kept, kept: true };
  }
  const response = await (options.fetch ?? fetch)(file.url, {
    signal: options.signal,
  }).catch((error: unknown) => {
    if (options.signal?.aborted) throw error;
    throw new ModelFileError(`Could not download ${model.model}.`);
  });
  if (!response.ok) {
    throw new ModelFileError(`Could not download ${model.model}.`);
  }
  const parts = await partsOf(response, file.bytes, options.onProgress);
  const joined = await (options.join ?? joinParts)(parts);
  if (joined.sha256 !== file.sha256) {
    throw new ModelFileError(`${model.model} did not download correctly.`);
  }
  options.signal?.throwIfAborted();
  const kept =
    (await keeping?.write(path, joined.file).then(
      () => true,
      () => false,
    )) ?? false;
  return { file: joined.file, kept };
}
