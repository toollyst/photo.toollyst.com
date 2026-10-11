import { findFaces, forgetFaces } from './faces';
import { answerModel, connectModels, modelFiles } from './files';
import { dropSession, openModel, runModel } from './onnx';
import type {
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
 * asks for faces and hands over models' files (`files.ts`).
 */

const scope = self as unknown as {
  postMessage(message: ModelWorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<ModelWorkerRequest>) => void) | null;
};

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

connectModels((msg) => scope.postMessage(msg));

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
    case 'forget-model':
      if (data.item === 'faces') forgetFaces();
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
  }
};
