import { describe, expect, it, vi } from 'vitest';

import type { AnswerMessage } from '../../src/answer-worker/questions';
import { handedOver } from '../../src/core/handed-over';
import { askApart } from '../../src/render/ask-apart';

class Stub {
  onmessage: ((event: { data: AnswerMessage }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  terminate = vi.fn();
  postMessage = vi.fn();
}
const pixels = () => ({
  width: 1,
  height: 1,
  mask: new Uint8ClampedArray(4),
  picture: null,
  parts: null,
});
const ask = (worker: Stub, signal?: AbortSignal) =>
  askApart(() => worker as unknown as Worker, 'measure', pixels(), signal);

describe('a question answered apart', () => {
  it('hands its pixels over, and ends the worker with the answer', async () => {
    const worker = new Stub();
    const asked = ask(worker);
    const [message, handed] = worker.postMessage.mock.calls[0];
    expect(message.question).toBe('measure');
    expect(handed).toEqual([message.asked.mask.buffer]);
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.onmessage?.({ data: { answer: { whole: null, parts: [] } } });
    expect(await asked).toEqual({ whole: null, parts: [] });
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('says why there is none, and ends once it is not wanted', async () => {
    const failed = new Stub();
    const asked = ask(failed);
    failed.onmessage?.({ data: { error: 'No canvas.' } });
    await expect(asked).rejects.toThrow('No canvas.');
    expect(failed.terminate).toHaveBeenCalled();

    const left = new Stub();
    const wanted = new AbortController();
    const late = ask(left, wanted.signal);
    wanted.abort();
    await expect(late).rejects.toThrow();
    expect(left.terminate).toHaveBeenCalled();
    await expect(ask(new Stub(), wanted.signal)).rejects.toThrow();
  });
});

it('hands over each buffer once, wherever it lies, and no plain numbers', () => {
  const one = new Float32Array(8);
  const found = handedOver({
    a: [one.subarray(0, 2), { deep: one.subarray(2) }],
    b: [1, 2, 3],
    c: new Uint8Array(2),
  });
  expect(found).toHaveLength(2);
  expect(found[0]).toBe(one.buffer);
});
