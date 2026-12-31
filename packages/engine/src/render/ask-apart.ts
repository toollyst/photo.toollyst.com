import type {
  AnswerMessage,
  AnswerRequest,
  Question,
  Questions,
} from '../answer-worker/questions';
import { handedOver } from '../core/handed-over';

/** Starts the answer worker, by the name of what it is asked. */
export type StartAnswer = (question: Question) => Worker;

/**
 * Main thread. One question answered in a worker of its own, which ends with
 * its answer, or once it isn't wanted (`signal`). The pixels and pictures in
 * what is asked are handed over: they are the worker's to close.
 */
export function askApart<Q extends Question>(
  start: StartAnswer,
  question: Q,
  asked: Questions[Q]['asked'],
  signal?: AbortSignal,
): Promise<Questions[Q]['answer']> {
  if (signal?.aborted) return Promise.reject(signal.reason);
  const worker = start(question);
  return new Promise<Questions[Q]['answer']>((resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), {
      once: true,
    });
    worker.onmessage = ({ data }: MessageEvent<AnswerMessage>) => {
      if ('error' in data) reject(new Error(data.error));
      else resolve(data.answer as Questions[Q]['answer']);
    };
    worker.onerror = (event) =>
      reject(new Error(event.message || `Stopped working out: ${question}.`));
    worker.postMessage(
      { question, asked } satisfies AnswerRequest<Q>,
      handedOver(asked),
    );
  }).finally(() => worker.terminate());
}
