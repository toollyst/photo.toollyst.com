import { handMoved } from '../render/screen/hand';
import { findBodies } from './bodies';
import { findFaces } from './faces';
import {
  answerModel,
  connectModels,
  forgetModel,
  modelFiles,
  modelOf,
} from './files';
import { loadedModels } from './held';
import { findIdentities } from './identities';
import { lookAt, readWords } from './looks';
import { openModel, runModel } from './onnx';
import { findPeople } from './people';
import type {
  FaceRuntime,
  ModelPortNote,
  ModelPortReply,
  ModelPortRequest,
  ModelWorkerMessage,
  ModelWorkerRequest,
} from './protocol';

/*
 * The model worker. Models run here, apart from the window and the render
 * worker: a model holds the thread it runs on for as long as it takes
 * (ONNX Runtime on the CPU, MediaPipe always), and here that holds up
 * nothing else. The render worker's layers ask over their port; the window
 * asks for faces and people and hands over models' files (`files.ts`).
 * What the loaded models hold is told on every port: it counts in the
 * render worker's memory budget, which asks for room back (`held.ts`).
 */

const scope = self as unknown as {
  postMessage(message: ModelWorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<ModelWorkerRequest>) => void) | null;
};

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

connectModels((msg) => scope.postMessage(msg));

/** Where MediaPipe loads from, as the window last said. */
let mediapipe: FaceRuntime | null = null;

/** The people in a picture (closed after), with MediaPipe from where the window said. */
async function people(image: ImageBitmap) {
  try {
    if (!mediapipe) throw new Error('Models are not available here.');
    return await findPeople(image, mediapipe);
  } finally {
    image.close();
  }
}

/** The render worker's newest port, told what the loaded models hold. */
let told: MessagePort | null = null;

const tell = (port: MessagePort | null) =>
  port?.postMessage({
    type: 'held',
    ...loadedModels.held(),
  } satisfies ModelPortNote);

loadedModels.whenChanged(() => tell(told));

/** Answers the render worker's layers on their port. */
function serve(port: MessagePort) {
  const reply = (answer: ModelPortReply, transfer: Transferable[] = []) =>
    port.postMessage(answer, transfer);
  // A render worker asks for a port when it starts: the newest is the one.
  told = port;
  tell(port);
  port.onmessage = async ({ data }: MessageEvent<ModelPortRequest>) => {
    if (data.type === 'hand') return handMoved(data.drawn);
    try {
      if (data.type === 'open') {
        reply({ id: data.id, value: await openModel(data.item, data.file) });
      } else if (data.type === 'text') {
        const { files } = await modelFiles(data.item, data.file);
        const value = new TextDecoder().decode(files[data.file]);
        reply({ id: data.id, value });
      } else if (data.type === 'model-of') {
        reply({ id: data.id, value: await modelOf(data.item) });
      } else if (data.type === 'make-room') {
        loadedModels.makeRoom(data.bytes);
        reply({ id: data.id });
      } else if (data.type === 'people') {
        const value = await people(data.image);
        reply({ id: data.id, value }, [value.classes.buffer]);
      } else {
        const outputs = await runModel(
          data.item,
          data.file,
          data.feeds,
          data.patient,
        );
        reply(
          { id: data.id, value: outputs },
          Object.values(outputs).map(({ data }) => data.buffer),
        );
      }
    } catch (error) {
      reply({ id: data.id, error: message(error) });
    }
  };
}

scope.onmessage = async ({ data }) => {
  switch (data.type) {
    case 'port':
      serve(data.port);
      break;
    case 'model':
      answerModel(data.id, data);
      break;
    case 'runtime':
      mediapipe = data.mediapipe;
      break;
    case 'forget-model':
      // Its files changed: the next use reads them again and opens anew.
      forgetModel(data.item);
      loadedModels.drop((key) => key.startsWith(`${data.item}#`));
      break;
    case 'faces':
      try {
        const value = await findFaces(data.image, data.runtime);
        scope.postMessage({ type: 'reply', id: data.id, value });
      } catch (error) {
        scope.postMessage({
          type: 'reply',
          id: data.id,
          error: message(error),
        });
      } finally {
        data.image.close();
      }
      break;
    case 'bodies':
      try {
        const value = await findBodies(data.image, data.runtime);
        scope.postMessage({ type: 'reply', id: data.id, value });
      } catch (error) {
        scope.postMessage({
          type: 'reply',
          id: data.id,
          error: message(error),
        });
      } finally {
        data.image.close();
      }
      break;
    case 'identities':
      try {
        const value = await findIdentities(data.image, data.runtime);
        scope.postMessage({ type: 'reply', id: data.id, value });
      } catch (error) {
        scope.postMessage({
          type: 'reply',
          id: data.id,
          error: message(error),
        });
      } finally {
        data.image.close();
      }
      break;
    case 'looks':
      try {
        const value = await lookAt(data.images);
        scope.postMessage({ type: 'reply', id: data.id, value }, [
          value.buffer,
        ]);
      } catch (error) {
        scope.postMessage({
          type: 'reply',
          id: data.id,
          error: message(error),
        });
      } finally {
        for (const image of data.images) image.close();
      }
      break;
    case 'words':
      try {
        const value = await readWords(data.words);
        scope.postMessage({ type: 'reply', id: data.id, value });
      } catch (error) {
        scope.postMessage({
          type: 'reply',
          id: data.id,
          error: message(error),
        });
      }
      break;
    case 'people':
      try {
        const value = await people(data.image);
        scope.postMessage({ type: 'reply', id: data.id, value }, [
          value.classes.buffer,
        ]);
      } catch (error) {
        scope.postMessage({
          type: 'reply',
          id: data.id,
          error: message(error),
        });
      }
      break;
  }
};
