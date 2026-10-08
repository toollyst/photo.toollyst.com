import { modelById, onWebgpu } from '../models/catalog';
import { forgetModel, modelFiles, workerAbilities } from './models';

/*
 * Worker only. ONNX models run by ONNX Runtime Web: on WebGPU when the model
 * needs it (`needs` in the catalog), else on the CPU (WASM), which every
 * device has and where results match everywhere. The runtime
 * loads from jsDelivr the first time, pinned; the model's file comes from
 * the device's model store (`modelFiles`). One session per item.
 */

// 1.30: 1.23's WebGPU kernels fail to compile on SCUNet (denoise); the
// other models give the same results on both.
const ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/';

export type Tensor = { data: Float32Array; dims: readonly number[] };

export type Session = {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, Tensor>>;
  release?(): Promise<void>;
};

export type Ort = {
  env: { logLevel?: string; wasm: { wasmPaths?: string; numThreads?: number } };
  InferenceSession: {
    create(
      model: Uint8Array,
      options?: {
        executionProviders?: string[];
        logSeverityLevel?: number;
      },
    ): Promise<Session>;
  };
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown;
};

const runtimes = new Map<string, Promise<Ort>>();

/** The runtime build for a backend: WebGPU's includes the CPU one. */
function runtime(gpu: boolean): Promise<Ort> {
  const file = gpu ? 'ort.webgpu.min.mjs' : 'ort.wasm.min.mjs';
  let loading = runtimes.get(file);
  if (!loading) {
    loading = (async () => {
      const ort: Ort = await import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ `${ORT_BASE}${file}`
      );
      ort.env.wasm.wasmPaths = ORT_BASE;
      // Threads need cross-origin isolation, which a static host can't promise.
      ort.env.wasm.numThreads = 1;
      ort.env.logLevel = 'error';
      return ort;
    })();
    runtimes.set(file, loading);
    loading.catch(() => runtimes.delete(file));
  }
  return loading;
}

type Loaded = { ort: Ort; session: Session; model: string };

/** Sessions by item and file: `<item>#<file>`. */
const sessions = new Map<string, Promise<Loaded>>();

/**
 * The item's model ready to run on this device: which model it is (its id),
 * the runtime and the session. `loading` is said while it loads. A model of
 * more than one graph (one per scale) runs its `file`th file.
 */
export function onnxSession(
  item: string,
  status: (message: string) => void,
  loading: string,
  file = 0,
): Promise<Loaded> {
  const key = `${item}#${file}`;
  let pending = sessions.get(key);
  if (!pending) {
    status(loading);
    pending = (async () => {
      const { model, files } = await modelFiles(item);
      // The main thread picked a model this worker can run.
      const entry = modelById(model);
      const gpu = Boolean(entry && onWebgpu(entry, await workerAbilities()));
      const ort = await runtime(gpu);
      const bytes = files[file];
      if (!bytes) throw new Error('The model has no such file.');
      const session = await ort.InferenceSession.create(bytes, {
        executionProviders: gpu ? ['webgpu'] : ['wasm'],
        // The graph's own notes (unused constants, CPU shape ops) are warnings
        // ONNX Runtime prints as console errors; only errors are.
        logSeverityLevel: 3,
      });
      return { ort, session, model };
    })();
    sessions.set(key, pending);
    pending.catch(() => sessions.delete(key));
  }
  return pending;
}

/** Lets an item's sessions go: its model was removed or updated. */
export async function dropSession(item: string) {
  const pending = [...sessions].filter(([key]) => key.startsWith(`${item}#`));
  for (const [key] of pending) sessions.delete(key);
  forgetModel(item);
  for (const [, session] of pending) {
    const loaded = await session.catch(() => null);
    await loaded?.session.release?.().catch(() => undefined);
  }
}
