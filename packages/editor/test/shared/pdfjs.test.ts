import { afterEach, describe, expect, it, vi } from 'vitest';

import { workerOf } from '../../src/shared/lib/pdfjs';

const sha256 = async (text: string) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)),
    ),
    (byte) => byte.toString(16).padStart(2, '0'),
  ).join('');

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
      workerOf('https://cdn.example/pdf.worker.min.js', await sha256(pinned)),
    ).rejects.toThrow(/SHA-256/);
    expect(started).toEqual([]);

    serve(pinned);
    await workerOf(
      'https://cdn.example/pdf.worker.min.js',
      await sha256(pinned),
    );
    expect(started).toHaveLength(1);
  });
});
