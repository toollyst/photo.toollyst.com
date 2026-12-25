import type { LutWorkerMessage, LutWorkerRequest } from './protocol';
import { serveLuts } from './serve';

/*
 * The LUT worker, which the window starts on first use
 * (`render/lut-reader.ts`): `.cube` files read on a thread of their own, so
 * no size of one holds up the window or a photo, and the window can end it
 * (terminate it) when a read is stopped; the next read starts it again.
 */

const scope = self as unknown as {
  postMessage(message: LutWorkerMessage, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<LutWorkerRequest>) => void) | null;
};

const answer = serveLuts((message, transfer) =>
  scope.postMessage(message, transfer),
);

scope.onmessage = ({ data }) => {
  void answer(data);
};
