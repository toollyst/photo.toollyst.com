import { livePaintGraph } from '../core/live-paint';
import type { FacesWorkerMessage, FacesWorkerRequest } from './protocol';

/*
 * The faces worker: one drawing's faces and edges, on a thread of its own,
 * which the window ends once it answered (`render/faces.ts`).
 */

const scope = self as unknown as {
  postMessage(message: FacesWorkerMessage): void;
  onmessage: ((event: MessageEvent<FacesWorkerRequest>) => void) | null;
};

scope.onmessage = ({ data: { path, gap } }) => {
  try {
    scope.postMessage({ graph: livePaintGraph(path, { gap }) });
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
