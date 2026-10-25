import { loadVtracer } from '../trace/vtracer';
import type { TraceWorkerMessage, TraceWorkerRequest } from './protocol';
import { serveTraces } from './serve';

/*
 * The trace worker, which the window starts on first use
 * (`render/tracer.ts`): Image Trace's VTracer, from the CDN, on a thread
 * of its own, so a trace of minutes holds up no photo's preview or
 * calculation, and the window can end it (terminate it) when the trace is
 * stopped; the next trace starts it again.
 */

const scope = self as unknown as {
  postMessage(message: TraceWorkerMessage): void;
  onmessage: ((event: MessageEvent<TraceWorkerRequest>) => void) | null;
};

const answer = serveTraces(
  (message) => scope.postMessage(message),
  loadVtracer,
);

scope.onmessage = ({ data }) => {
  void answer(data);
};
