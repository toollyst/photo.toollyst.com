import type { ModelAbilities } from '../models/catalog';
import type { ModelFiles, ModelWorkerMessage } from './protocol';

/*
 * Model worker only. Models' files, asked of the main thread, which
 * downloads them once, checks them and keeps them on the device (the
 * editor's model store). They are not kept here too (RT-186): a model
 * reads them as it opens and lets them go; one let go to make room opens
 * again from the device's files. Only which model each item runs with is
 * remembered while the worker lives.
 */

type Answer = { model: string; files: Uint8Array[] };

let post: ((message: ModelWorkerMessage) => void) | null = null;
let nextId = 1;
const waiting = new Map<
  number,
  { resolve: (answer: Answer) => void; reject: (error: Error) => void }
>();
/** Files being asked for, by item and which: one question for those who ask meanwhile. */
const asking = new Map<string, Promise<Answer>>();
/** Which model each item runs with, once asked. */
const models = new Map<string, string>();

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

/**
 * The model an item runs with on this device, and its files in catalog
 * order: every one, or the `files`th graph and its weights (the others
 * empty).
 */
export function modelFiles(
  item: string,
  files: ModelFiles = 'all',
): Promise<Answer> {
  const key = `${item}:${files}`;
  let pending = asking.get(key);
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
          post({ type: 'model', id, item, can, files });
        }),
    );
    asking.set(key, pending);
    pending
      .then(({ model }) => {
        // Unless the model was removed or updated meanwhile.
        if (asking.get(key) === pending) models.set(item, model);
      })
      .catch(() => undefined);
    // Not kept: those who asked hold the bytes while they need them.
    void pending
      .finally(() => {
        if (asking.get(key) === pending) asking.delete(key);
      })
      .catch(() => undefined);
  }
  return pending;
}

/** Which model an item runs with on this device, by id: asked without its files the first time. */
export async function modelOf(item: string): Promise<string> {
  return models.get(item) ?? (await modelFiles(item, 'none')).model;
}

/** Forgets which model an item runs with, e.g. after the person removed or updated it. */
export function forgetModel(item: string) {
  models.delete(item);
  for (const key of [...asking.keys()]) {
    if (key.startsWith(`${item}:`)) asking.delete(key);
  }
}
