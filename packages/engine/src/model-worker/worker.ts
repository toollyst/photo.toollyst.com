import { findBodies, forgetBodies } from './bodies';
import { findFaces, forgetFaces } from './faces';
import { answerModel, connectModels, modelFiles } from './files';
import { findIdentities } from './identities';
import { dropSession, openModel, runModel } from './onnx';
import { findPeople, forgetPeople } from './people';
import type {
  FaceRuntime,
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

/** Answers the render worker's layers on their port. */
function serve(port: MessagePort) {
  const reply = (answer: ModelPortReply, transfer: Transferable[] = []) =>
    port.postMessage(answer, transfer);
  port.onmessage = async ({ data }: MessageEvent<ModelPortRequest>) => {
    try {
      if (data.type === 'open') {
        reply({ id: data.id, value: await openModel(data.item, data.file) });
      } else if (data.type === 'model-of') {
        const { model } = await modelFiles(data.item);
        reply({ id: data.id, value: model });
      } else if (data.type === 'people') {
        const value = await people(data.image);
        reply({ id: data.id, value }, [value.classes.buffer]);
      } else {
        const outputs = await runModel(data.item, data.file, data.feeds);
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
      if (data.item === 'faces') forgetFaces();
      if (data.item === 'bodies') forgetBodies();
      if (data.item === 'people') forgetPeople();
      void dropSession(data.item);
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
