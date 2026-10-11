import type { ModelAbilities } from '../models/catalog';
import type { ModelWorkerMessage } from './protocol';

/*
 * Model worker only. Models' files, asked of the main thread, which
 * downloads them once, checks them and keeps them on the device (the
 * editor's model store). Each item's files are asked for once while the
 * worker lives.
 */

type Answer = { model: string; files: Uint8Array[] };

let post: ((message: ModelWorkerMessage) => void) | null = null;
let nextId = 1;
const waiting = new Map<
  number,
  { resolve: (answer: Answer) => void; reject: (error: Error) => void }
>();
const loaded = new Map<string, Promise<Answer>>();

/** Set by the worker: how messages reach the main thread. */
export function connectModels(send: (message: ModelWorkerMessage) => void) {
  post = send;
}

/** The main thread's answer to a `model` message. */
export function answerModel(
  id: number,
  answer: { model?: string; files?: ArrayBuffer[]; error?: string },
) {
  const asked = waiting.get(id);
  if (!asked) return;
  waiting.delete(id);
  if (answer.model && answer.files) {
    asked.resolve({
      model: answer.model,
      files: answer.files.map((buffer) => new Uint8Array(buffer)),
    });
  } else {
    asked.reject(new Error(answer.error ?? 'The model is not available.'));
  }
}

let abilities: Promise<ModelAbilities> | null = null;

/** What this worker can run: WebGPU with room for large graphs. */
export function workerAbilities(): Promise<ModelAbilities> {
  abilities ??= (async () => {
    const gpu = (
      navigator as {
        gpu?: {
          requestAdapter(): Promise<{
            limits: { maxStorageBuffersPerShaderStage: number };
          } | null>;
        };
      }
    ).gpu;
    const adapter = await gpu?.requestAdapter().catch(() => null);
    return {
      webgpu: (adapter?.limits.maxStorageBuffersPerShaderStage ?? 0) >= 8,
    };
  })();
  return abilities;
}

/** The model an item runs with on this device, and its files, in catalog order. */
export function modelFiles(item: string): Promise<Answer> {
  let pending = loaded.get(item);
  if (!pending) {
    pending = workerAbilities().then(
      (can) =>
        new Promise<Answer>((resolve, reject) => {
          if (!post) {
            reject(new Error('Models are not available here.'));
            return;
          }
          const id = nextId++;
          waiting.set(id, { resolve, reject });
          post({ type: 'model', id, item, can });
        }),
    );
    loaded.set(item, pending);
    // A failed download shouldn't stick: the next run asks again.
    pending.catch(() => loaded.delete(item));
  }
  return pending;
}

/** Forgets an item's files, e.g. after the person removed or updated its model. */
export function forgetModel(item: string) {
  loaded.delete(item);
}
