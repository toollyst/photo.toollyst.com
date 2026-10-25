import { renderEngine } from '@photo/engine';
import { heifTestFile } from '@photo/engine/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { heifToPicture } from '../../src/features/open-photo/lib/heic';
import { isAvif } from '../../src/shared/lib/image';

/*
 * A HEIC or AVIF of more than 8 bits (a phone's 10-bit photo, HDR) opens
 * at its depth: the render worker decodes it (`renderEngine.decodePicture`,
 * its decoder from the CDN) and the photo keeps its bits
 * (docs/high-bit-pipeline.md, P2). It opens as the file itself, which the
 * 32-bit engine reads at that depth when it decodes the photo (P7). An
 * 8-bit one opens as before, and so does a deep one when that decoder
 * can't load.
 */

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  const { fileWorkers } = await import('../file-workers');
  return { ...engine, renderEngine: fileWorkers() };
});

class NodeImageData {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}

class NodeCanvas {
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  getContext() {
    return { putImageData: () => {} };
  }
  async convertToBlob(options: { type: string }) {
    return new Blob(['png'], { type: options.type });
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const asFile = (bytes: Uint8Array, name: string, type: string) =>
  new File([bytes as BlobPart], name, { type });

describe('opening a HEIC or AVIF', () => {
  it('knows AVIF by type or name', () => {
    expect(isAvif(new File([], 'x', { type: 'image/avif' }))).toBe(true);
    expect(isAvif(new File([], 'HDR.AVIF'))).toBe(true);
    expect(isAvif(new File([], 'x.heic', { type: 'image/heic' }))).toBe(false);
  });

  for (const [codec, name, type] of [
    ['hevc', 'IMG_0001.HEIC', 'image/heic'],
    ['av1', 'hdr.avif', 'image/avif'],
  ] as const) {
    it(`reads a 10-bit ${name.split('.')[1]} at its depth in the render worker, opening the file itself with its bits`, async () => {
      vi.stubGlobal('ImageData', NodeImageData);
      vi.stubGlobal('OffscreenCanvas', NodeCanvas);
      const decode = vi.spyOn(renderEngine, 'decodePicture').mockResolvedValue({
        width: 1,
        height: 1,
        data: new Uint8ClampedArray(4),
        bits: 10,
      });
      const file = asFile(
        heifTestFile({ codec, bits: 10, cicp: [9, 16, 9] }),
        name,
        type,
      );
      const opened = await heifToPicture(file);
      expect(decode).toHaveBeenCalledWith(file);
      expect(opened.blob).toBe(file);
      expect(opened.bits).toBe(10);
    });
  }

  it('leaves an 8-bit AVIF to the browser, as before', async () => {
    const decode = vi.spyOn(renderEngine, 'decodePicture');
    const file = asFile(
      heifTestFile({ codec: 'av1', bits: 8 }),
      'a.avif',
      'image/avif',
    );
    const opened = await heifToPicture(file);
    expect(decode).not.toHaveBeenCalled();
    expect(opened.blob).toBe(file);
    expect(opened.bits).toBeUndefined();
  });

  it('opens a deep AVIF at 8 bits when its decoder can’t load', async () => {
    vi.spyOn(renderEngine, 'decodePicture').mockRejectedValue(
      new Error('Failed to fetch'),
    );
    const file = asFile(
      heifTestFile({ codec: 'av1', bits: 12 }),
      'a.avif',
      'image/avif',
    );
    const opened = await heifToPicture(file);
    expect(opened.blob).toBe(file);
    expect(opened.bits).toBeUndefined();
  });
});
