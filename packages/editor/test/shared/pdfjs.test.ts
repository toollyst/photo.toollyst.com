import { createHash } from 'node:crypto';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { workerOf } from '../../src/shared/lib/pdfjs';

const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

describe("pdf.js's worker", () => {
  const started: string[] = [];
  afterEach(() => {
    vi.unstubAllGlobals();
    started.length = 0;
  });
  const serve = (text: string) => {
    vi.stubGlobal('fetch', async () => new Response(text));
    vi.stubGlobal(
      'Worker',
      class {
        constructor(url: string) {
          started.push(url);
        }
      },
    );
  };

  // RT-102: the worker runs the CDN's text as code, so it is the pinned
  // file or nothing.
  it('starts only from the text it pins', async () => {
    const pinned = 'self.onmessage = () => {};';
    serve('self.onmessage = () => { steal(); };');
    await expect(
      workerOf('https://cdn.example/pdf.worker.min.js', sha256(pinned)),
    ).rejects.toThrow(/SHA-256/);
    expect(started).toEqual([]);

    serve(pinned);
    await workerOf('https://cdn.example/pdf.worker.min.js', sha256(pinned));
    expect(started).toHaveLength(1);
  });
});
