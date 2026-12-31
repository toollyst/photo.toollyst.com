import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * A model's run on the GPU, resting while a hand moves a value: the
 * browser's classes are stood in for, and say what reached them.
 */

let said: string[] = [];

class Queue {
  submit(commands: unknown[]) {
    said.push(`work ${commands[0]}`);
  }
  writeBuffer(_buffer: unknown, _at: number, data: Uint8Array) {
    said.push(`write ${data.join()}`);
  }
}
class Buffer {
  async mapAsync() {
    said.push('read');
  }
  destroy() {
    said.push('gone');
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  said = [];
  // New classes each time: what is made to ask first is put on them.
  vi.stubGlobal('GPUQueue', class extends Queue {});
  vi.stubGlobal('GPUBuffer', class extends Buffer {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const load = async () => ({
  ...(await import('../../src/model-worker/gpu-line')),
  ...(await import('../../src/render/screen/hand')),
  queue: new GPUQueue(),
  buffer: new GPUBuffer(),
});

const work = (name: string) => [name] as unknown as GPUCommandBuffer[];

describe('a model’s work on the GPU', () => {
  it('rests while a hand moves a value, and goes on in the order it was asked', async () => {
    const { inLine, handMoved, handTime, queue, buffer } = await load();
    const before = handTime();
    const run = inLine(async () => {
      const data = Uint8Array.of(1, 2);
      queue.submit(work('a'));
      await buffer.mapAsync(1);
      await new Promise((done) => setTimeout(done, 500));
      queue.submit(work('b'));
      queue.writeBuffer(buffer, 0, data);
      // The runtime uses its memory again before the write goes.
      data.fill(9);
      queue.submit(work('c'));
      buffer.destroy();
      await buffer.mapAsync(1);
      return 'drawn';
    });
    await vi.advanceTimersByTimeAsync(300);
    expect(said).toEqual(['work a', 'read']);
    // Two seconds of a hand on a slider, each picture drawn at once.
    for (let i = 0; i < 20; i++) {
      handMoved();
      handMoved(true);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(said).toEqual(['work a', 'read']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(said.slice(2)).toEqual([
      'work b',
      'write 1,2',
      'work c',
      'gone',
      'read',
    ]);
    expect(await run).toBe('drawn');
    // How long that was is known: a tile's time is told without it.
    expect(handTime() - before).toBe(2900);
  });

  it('goes at once without a hand, and of a run that may not wait with one', async () => {
    const { inLine, handMoved, queue, buffer } = await load();
    await inLine(async () => {
      queue.submit(work('a'));
      expect(said).toEqual(['work a']);
    });
    handMoved();
    queue.submit(work('b'));
    buffer.destroy();
    expect(said).toEqual(['work a', 'work b', 'gone']);
  });
});
