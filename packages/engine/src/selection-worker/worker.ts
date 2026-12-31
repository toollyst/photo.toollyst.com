import { drawOutline, pixelsOf } from './outline';
import type {
  SelectionWorkerMessage,
  SelectionWorkerRequest,
} from './protocol';
import { serveSelections } from './serve';

/*
 * A selection worker, which the window starts on first use
 * (`render/mask/selections.ts`), twice: one draws the line round the selection
 * on the stage, the other works out what the line is drawn from. Neither
 * waits for a photo being calculated.
 */

const scope = self as unknown as {
  postMessage(message: SelectionWorkerMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<SelectionWorkerRequest>) => void) | null;
};

const answer = serveSelections(
  (message, transfer) => scope.postMessage(message, transfer),
  drawOutline,
  pixelsOf,
);

scope.onmessage = ({ data }) => answer(data);
