import type {
  ModelPortNote,
  ModelPortRequest,
  OpenedModel,
  TensorData,
} from '../../model-worker/protocol';
import type { PeopleFound } from '../../selection/people';
import { GivenPorts } from '../given-ports';
import { forgetElsewhere, holdElsewhere } from '../memory-budget';
import type { WorkerMessage } from '../protocol';

/*
 * Worker only. The render worker's layers run models in the model worker,
 * over a port the main thread gives on first use: a model holds its thread
 * for seconds, and this worker keeps answering meanwhile (other photos,
 * frames, a newer run). A layer sees a runtime and a session as ONNX
 * Runtime gives them; each `run` crosses to the model worker and back.
 * What the model worker's loaded models hold comes over the same port and
 * counts in this worker's memory budget, which asks it for room back
 * (`make-room`) when short (RT-186).
 */

/** What a run gives: the graphs here give numbers. */
type Tensor = Extract<TensorData, { data: Float32Array }>;

/** Inputs as the layers build them, the way ONNX Runtime's Tensor takes them. */
class LocalTensor {
  constructor(
    readonly type: 'float32' | 'int64',
    readonly data: Float32Array | BigInt64Array,
    readonly dims: readonly number[],
  ) {}
}

type Session = {
  inputNames: readonly string[];
  outputNames: readonly string[];
  /** `patient`: it takes seconds nobody waits on alone, and rests while a hand moves a value. */
  run(
    feeds: Record<string, unknown>,
    options?: { patient?: boolean },
  ): Promise<Record<string, Tensor>>;
};

type Loaded = {
  ort: { Tensor: typeof LocalTensor };
  session: Session;
  model: string;
};

let post: ((message: WorkerMessage) => void) | null = null;
/** The port to the model worker, asked of the main thread on first use. */
const models = new GivenPorts<ModelPortRequest>(
  () => {
    post?.({ type: 'model-port' });
    return Boolean(post);
  },
  'The model stopped. Try again.',
  'Models are not available here.',
  (note) => {
    const { type, bytes, idle } = note as ModelPortNote;
    if (type === 'held') holdElsewhere('models', { bytes, idle }, makeRoom);
  },
);

/** Asks the model worker to let go of idle models until about `bytes` come back. */
function makeRoom(bytes: number) {
  ask((id) => ({ id, type: 'make-room', bytes })).catch(() => undefined);
}
/** What each item's graph takes, by `<item>#<file>`. */
const sessions = new Map<string, Promise<Loaded>>();

/** Set by the worker: how messages reach the main thread. */
export function connectModels(send: (message: WorkerMessage) => void) {
  post = send;
}

/** The main thread's answer to `model-port`: the port to the model worker. */
export function modelPort(given: MessagePort) {
  models.given([given]);
}

/** A hand moves a value now (`hand.ts`): what may wait for it there does. */
export const handMovedToModels = (drawn?: boolean) =>
  models.tell({ type: 'hand', drawn });

/** The model worker stopped: what was asked of it fails, the next use starts it again. */
export function modelsLost() {
  sessions.clear();
  names.clear();
  models.lost();
  // What it held went with it.
  forgetElsewhere('models');
}

async function ask<T>(
  request: (id: number) => ModelPortRequest,
  transfer: Transferable[] = [],
): Promise<T> {
  const [port] = await models.get();
  return models.ask<T>(port, request, transfer);
}

/** Which model each item runs with, as the window said: until it is removed or updated (`forgetSessions`). */
const names = new Map<string, Promise<string>>();

/** Which model the item runs with on this device, by id: neither opened nor downloaded for that. */
export function modelOf(item: string): Promise<string> {
  let name = names.get(item);
  if (!name) {
    name = ask<string>((id) => ({ id, type: 'model-of', item }));
    names.set(item, name);
    name.catch(() => names.delete(item));
  }
  return name;
}

/** The text of one of the item's files, which its graphs go by. */
export const modelText = (item: string, file: number): Promise<string> =>
  ask((id) => ({ id, type: 'text', item, file }));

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
    pending = ask<OpenedModel>((id) => ({ id, type: 'open', item, file })).then(
      ({ model, inputNames, outputNames }) => ({
        ort: { Tensor: LocalTensor },
        model,
        session: {
          inputNames,
          outputNames,
          async run(feeds, { patient = false } = {}) {
            // Copies of the inputs, transferred: a layer may keep its arrays.
            const sent: Record<string, TensorData> = {};
            for (const [name, tensor] of Object.entries(feeds)) {
              const { data, dims } = tensor as LocalTensor;
              sent[name] =
                data instanceof BigInt64Array
                  ? { type: 'int64', data: data.slice(), dims }
                  : { data: data.slice(), dims };
            }
            return ask<Record<string, Tensor>>(
              (id) => ({ id, type: 'run', item, file, feeds: sent, patient }),
              Object.values(sent).map(({ data }) => data.buffer),
            );
          },
        },
      }),
    );
    sessions.set(key, pending);
    pending.catch(() => sessions.delete(key));
  }
  return pending;
}

/**
 * The people in a picture (handed over: the caller no longer has it), as
 * the people model and the face model find them in the model worker.
 */
export const findPeopleAt = (image: ImageBitmap) =>
  ask<PeopleFound>((id) => ({ id, type: 'people', image }), [image]);

const forgotten = new Map<string, (() => void)[]>();

/** Calls `listener` whenever an item's model is removed or updated: what it answered is another model's now. */
export function whenForgotten(item: string, listener: () => void) {
  forgotten.set(item, [...(forgotten.get(item) ?? []), listener]);
}

/** Forgets what an item's model takes: it was removed or updated. */
export function forgetSessions(item: string) {
  names.delete(item);
  for (const key of [...sessions.keys()]) {
    if (key.startsWith(`${item}#`)) sessions.delete(key);
  }
  for (const listener of forgotten.get(item) ?? []) listener();
}
