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

/** Reads a response's body, telling how much has come. */
async function readAll(
  response: Response,
  total: number,
  onProgress?: (received: number, total: number) => void,
): Promise<Uint8Array> {
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress?.(received, total);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

/**
 * A model's file as bytes: kept on the device, or downloaded, checked and
 * kept (if keeping fails, it is still returned, for this time only). Throws a
 * ModelFileError when the download fails or its hash is not the pinned one,
 * and the signal's reason when it is stopped, even after the last bytes came:
 * nothing is kept then.
 */
export async function modelFile(
  model: ModelEntry,
  file: ModelFile,
  options: {
    keeping?: ModelKeeping | null;
    fetch?: typeof fetch;
    signal?: AbortSignal;
    onProgress?: (received: number, total: number) => void;
  } = {},
): Promise<Uint8Array> {
  const path = modelPath(model, file);
  const kept = await options.keeping?.read(path).catch(() => null);
  if (kept && kept.size === file.bytes) {
    return new Uint8Array(await kept.arrayBuffer());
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
  const bytes = await readAll(response, file.bytes, options.onProgress);
  if ((await sha256(bytes)) !== file.sha256) {
    throw new ModelFileError(`${model.model} did not download correctly.`);
  }
  options.signal?.throwIfAborted();
  await options.keeping
    ?.write(path, new Blob([bytes as BlobPart]))
    .catch(() => undefined);
  return bytes;
}
