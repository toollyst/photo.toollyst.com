import type { TraceWorkerMessage, TraceWorkerRequest } from './protocol';
import { serveTraces } from './serve';

/*
 * The trace worker, which the window starts on first use
 * (`render/tracer.ts`): Image Trace on a thread of its own, so a long one
 * holds up no photo's preview or calculation, and the window can end it
 * (terminate it) when the trace is stopped; the next trace starts it again.
 */

const scope = self as unknown as {
  postMessage(message: TraceWorkerMessage): void;
  onmessage: ((event: MessageEvent<TraceWorkerRequest>) => void) | null;
};

const answer = serveTraces((message) => scope.postMessage(message));

scope.onmessage = ({ data }) => answer(data);
