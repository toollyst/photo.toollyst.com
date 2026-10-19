import { modelById, onWebgpu } from '../models/catalog';
import { forgetModel, modelFiles, workerAbilities } from './files';
import type { OpenedModel, TensorData } from './protocol';

/*
 * Model worker only. ONNX models run by ONNX Runtime Web: on WebGPU when the
 * model needs it (`needs` in the catalog), else on the CPU (WASM), which
 * every device has and where results match everywhere. The runtime
 * loads from jsDelivr the first time, pinned; the model's file comes from
 * the device's model store (`modelFiles`). One session per item and file.
 */

// 1.30: 1.23's WebGPU kernels fail to compile on SCUNet (denoise); the
// other models give the same results on both.
const ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/';

type Session = {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, TensorData>>;
  release?(): Promise<void>;
};

type Ort = {
  env: { logLevel?: string; wasm: { wasmPaths?: string; numThreads?: number } };
  InferenceSession: {
    create(
      model: Uint8Array,
      options?: {
        executionProviders?: string[];
        logSeverityLevel?: number;
        externalData?: { path: string; data: Uint8Array }[];
      },
    ): Promise<Session>;
  };
  Tensor: new (
    type: 'float32' | 'int64',
    data: Float32Array | BigInt64Array,
    dims: number[],
  ) => unknown;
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
 * the runtime and the session. A model of more than one graph (one per
 * scale) runs its `file`th file.
 */
function onnxSession(item: string, file: number): Promise<Loaded> {
  const key = `${item}#${file}`;
  let pending = sessions.get(key);
  if (!pending) {
    pending = (async () => {
      const { model, files } = await modelFiles(item);
      // The main thread picked a model this worker can run.
      const entry = modelById(model);
      const gpu = Boolean(entry && onWebgpu(entry, await workerAbilities()));
      const ort = await runtime(gpu);
      const bytes = files[file];
      if (!bytes) throw new Error('The model has no such file.');
      // A graph whose weights are a file of their own, by the name it gives them.
      const external = entry?.files[file]?.externalData;
      const weights = external ? files[external.file] : undefined;
      const session = await ort.InferenceSession.create(bytes, {
        ...(external && weights
          ? { externalData: [{ path: external.path, data: weights }] }
          : {}),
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

/** Loads the item's model and says which it is and what it takes. */
export async function openModel(
  item: string,
  file: number,
): Promise<OpenedModel> {
  const { model, session } = await onnxSession(item, file);
  return {
    model,
    inputNames: session.inputNames,
    outputNames: session.outputNames,
  };
}

/** The last run asked of each session, by `<item>#<file>`. */
const turns = new Map<string, Promise<unknown>>();

/**
 * Runs `work` once the session's runs before it have ended. ONNX Runtime
 * Web takes one run at a time on a session (on WebGPU a second never ends),
 * and two looks at a photo can ask at once.
 */
function inTurn<T>(key: string, work: () => Promise<T>): Promise<T> {
  const mine = (turns.get(key) ?? Promise.resolve()).then(work);
  const ended = mine.catch(() => undefined);
  turns.set(key, ended);
  void ended.then(() => {
    if (turns.get(key) === ended) turns.delete(key);
  });
  return mine;
}

/**
 * Runs the item's model on these inputs, in turn. The outputs are copies of
 * their own, ready to transfer: a runtime may give views into its memory.
 */
export async function runModel(
  item: string,
  file: number,
  feeds: Record<string, TensorData>,
): Promise<Record<string, TensorData>> {
  const { ort, session } = await onnxSession(item, file);
  const inputs: Record<string, unknown> = {};
  for (const [name, { data, dims, type }] of Object.entries(feeds)) {
    inputs[name] = new ort.Tensor(type ?? 'float32', data, [...dims]);
  }
  const outputs = await inTurn(`${item}#${file}`, () => session.run(inputs));
  const copies: Record<string, TensorData> = {};
  for (const [name, tensor] of Object.entries(outputs)) {
    copies[name] =
      tensor.type === 'int64'
        ? { type: 'int64', data: tensor.data.slice(), dims: [...tensor.dims] }
        : { data: tensor.data.slice(), dims: [...tensor.dims] };
  }
  return copies;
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
