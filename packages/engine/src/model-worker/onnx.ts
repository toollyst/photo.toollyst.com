import { importCode } from '../core/import-code';
import { deviceAbilities } from '../models/abilities';
import { modelById, onWebgpu } from '../models/catalog';
import { modelFiles } from './files';
import { inLine } from './gpu-line';
import {
  type Footprint,
  loadedModels,
  type Opened,
  onnxFootprint,
} from './held';
import type { OpenedModel, TensorData } from './protocol';
import { oneAtATime } from './turns';

/*
 * Model worker only. ONNX models run by ONNX Runtime Web: on WebGPU when the
 * model needs it (`needs` in the catalog), else on the CPU (WASM), which
 * every device has and where results match everywhere. The runtime
 * loads from jsDelivr the first time, pinned; the model's file comes from
 * the device's model store (`modelFiles`). One session per item and file,
 * kept while it is used (`held.ts`: idle ones go when the memory budget is
 * short or after a while, and open again when next asked).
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
        executionProviders?: (
          | string
          | { name: string; forceCpuNodeNames: readonly string[] }
        )[];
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

/** Every call into a runtime (opening, running, letting go), one at a time. */
const inTurn = oneAtATime();

/** The runtime build for a backend: WebGPU's includes the CPU one. */
const runtimeFile = (gpu: boolean) =>
  gpu ? 'ort.webgpu.min.mjs' : 'ort.wasm.min.mjs';

function runtime(gpu: boolean): Promise<Ort> {
  const file = runtimeFile(gpu);
  let loading = runtimes.get(file);
  if (!loading) {
    loading = (async () => {
      const ort: Ort = await importCode(`${ORT_BASE}${file}`);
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

/**
 * Opens the item's model on this device: which model it is (its id), the
 * runtime and the session. A model of more than one graph (one per scale)
 * runs its `file`th file. Says what it will hold before it opens.
 */
async function openSession(
  item: string,
  file: number,
  expect: (footprint: Footprint) => void,
): Promise<Opened<Loaded>> {
  const { model, files } = await modelFiles(item, file);
  // The main thread picked a model this worker can run.
  const entry = modelById(model);
  const gpu = Boolean(entry && onWebgpu(entry, await deviceAbilities()));
  const ort = await runtime(gpu);
  const bytes = files[file];
  if (!bytes?.byteLength) throw new Error('The model has no such file.');
  // A graph whose weights are a file of their own, by the name it gives them.
  const external = entry?.files[file]?.externalData;
  const weights = external ? files[external.file] : undefined;
  expect(
    onnxFootprint(
      bytes.byteLength + (weights?.byteLength ?? 0),
      gpu,
      runtimeFile(gpu),
    ),
  );
  const cpuNodes = entry?.files[file]?.cpuNodes;
  const session = await inTurn(() =>
    ort.InferenceSession.create(bytes, {
      ...(external && weights
        ? { externalData: [{ path: external.path, data: weights }] }
        : {}),
      executionProviders: [
        !gpu
          ? 'wasm'
          : cpuNodes
            ? { name: 'webgpu', forceCpuNodeNames: cpuNodes }
            : 'webgpu',
      ],
      // The graph's own notes (unused constants, CPU shape ops) are warnings
      // ONNX Runtime prints as console errors; only errors are.
      logSeverityLevel: 3,
    }),
  );
  return {
    value: { ort, session, model },
    release: async () => {
      const release = session.release?.bind(session);
      if (release) await inTurn(release);
    },
  };
}

/** Runs `work` with the item's `file`th session, opened unless it is loaded. */
const withSession = <R>(
  item: string,
  file: number,
  work: (loaded: Loaded, ran: (bytes: number) => void) => Promise<R>,
) =>
  loadedModels.use(
    `${item}#${file}`,
    (expect) => openSession(item, file, expect),
    work,
  );

/** Loads the item's model and says which it is and what it takes. */
export function openModel(item: string, file: number): Promise<OpenedModel> {
  return withSession(item, file, async ({ model, session }) => ({
    model,
    inputNames: session.inputNames,
    outputNames: session.outputNames,
  }));
}

/**
 * Runs the item's model on these inputs, in turn (`turns.ts`). The outputs
 * are copies of their own, ready to transfer: a runtime may give views into
 * its memory. A `patient` one leaves the GPU to the screen while a hand
 * moves a value.
 */
export function runModel(
  item: string,
  file: number,
  feeds: Record<string, TensorData>,
  patient = false,
): Promise<Record<string, TensorData>> {
  return withSession(item, file, async ({ ort, session }, ran) => {
    const inputs: Record<string, unknown> = {};
    let bytes = 0;
    for (const [name, { data, dims, type }] of Object.entries(feeds)) {
      inputs[name] = new ort.Tensor(type ?? 'float32', data, [...dims]);
      bytes += data.byteLength;
    }
    // Copied before the next call into the runtime can touch its memory.
    const copies = await inTurn(async () => {
      const run = () => session.run(inputs);
      const outputs = await (patient ? inLine(run) : run());
      const copies: Record<string, TensorData> = {};
      for (const [name, tensor] of Object.entries(outputs)) {
        copies[name] =
          tensor.type === 'int64'
            ? {
                type: 'int64',
                data: tensor.data.slice(),
                dims: [...tensor.dims],
              }
            : { data: tensor.data.slice(), dims: [...tensor.dims] };
      }
      return copies;
    });
    for (const { data } of Object.values(copies)) bytes += data.byteLength;
    // What a run took and gave: the runtime keeps about that much after it.
    ran(bytes);
    return copies;
  });
}
