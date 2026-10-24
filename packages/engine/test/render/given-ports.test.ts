import { describe, expect, it } from 'vitest';

import { GivenPorts } from '../../src/render/given-ports';

/*
 * The render worker asks the main thread for its ports to other workers.
 * When those stop before the main thread answers (or never start), the
 * question waiting fails and the next one asks again (RT-144): nothing
 * waits on it for ever.
 */

describe('ports given by the main thread', () => {
  it('fails a question still waiting when the workers stop, and asks again', async () => {
    let asked = 0;
    const ports = new GivenPorts(
      () => {
        asked++;
        return true;
      },
      'They stopped.',
      'None here.',
    );
    const first = ports.get();
    ports.lost();
    await expect(first).rejects.toThrow('They stopped.');
    const second = ports.get();
    expect(asked).toBe(2);
    const { port1 } = new MessageChannel();
    ports.given([port1]);
    await expect(second).resolves.toEqual([port1]);
    port1.close();
  });

  it('says when there is no one to ask', async () => {
    const ports = new GivenPorts(() => false, 'They stopped.', 'None here.');
    await expect(ports.get()).rejects.toThrow('None here.');
  });
});
