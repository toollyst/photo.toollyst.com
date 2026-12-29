import { livePaintGraph } from '../core/live-paint';
import { pack } from './packed';
import type { FacesWorkerMessage, FacesWorkerRequest } from './protocol';

/*
 * The faces worker: one drawing's faces and edges, on a thread of its own,
 * which the window ends once it answered (`render/faces.ts`).
 */

const scope = self as unknown as {
  postMessage(message: FacesWorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<FacesWorkerRequest>) => void) | null;
};

scope.onmessage = ({ data: { path, gap } }) => {
  try {
    const packed = pack(livePaintGraph(path, { gap }));
    scope.postMessage({ packed }, [packed.points.buffer, packed.counts.buffer]);
  } catch (error) {
    scope.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
