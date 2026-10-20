import { describe, expect, it } from 'vitest';

import { oneAtATime } from '../../src/model-worker/turns';

/** A work that ends when told, saying when it started and ended. */
function work(name: string, said: string[], fails = false) {
  let end = () => {};
  const ended = new Promise<void>((resolve) => {
    end = resolve;
  });
  return {
    end,
    run: async () => {
      said.push(`${name} starts`);
      await ended;
      said.push(`${name} ends`);
      if (fails) throw new Error(name);
      return name;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('calls into the model runtime', () => {
  it('starts a call only once the one before it has ended, whatever session it is for', async () => {
    const said: string[] = [];
    const turn = oneAtATime();
    // SAM: the encoder for one picture, meanwhile the decoder opens for another.
    const encoder = work('encoder', said);
    const decoder = work('decoder', said);
    const first = turn(encoder.run);
    const second = turn(decoder.run);
    await settle();
    expect(said).toEqual(['encoder starts']);
    encoder.end();
    await settle();
    expect(said).toEqual(['encoder starts', 'encoder ends', 'decoder starts']);
    decoder.end();
    expect(await first).toBe('encoder');
    expect(await second).toBe('decoder');
  });

  it('goes on after a call fails', async () => {
    const said: string[] = [];
    const turn = oneAtATime();
    const broken = work('broken', said, true);
    const next = work('next', said);
    const first = turn(broken.run);
    const second = turn(next.run);
    broken.end();
    await expect(first).rejects.toThrow('broken');
    await settle();
    next.end();
    expect(await second).toBe('next');
    expect(said).toEqual([
      'broken starts',
      'broken ends',
      'next starts',
      'next ends',
    ]);
  });
});
