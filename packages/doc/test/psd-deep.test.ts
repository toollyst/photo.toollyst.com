import { deepenPsd, type FloatPicture, withPsdChannels } from '@photo/engine';
import { initializeCanvas, readPsd, writePsdUint8Array } from 'ag-psd';
import { describe, expect, it } from 'vitest';

/*
 * The app's Photoshop file at 16 and 32 bits: what ag-psd writes (at 8
 * bits only) for the layers the app hands it, made deeper by the engine
 * (`deepenPsd`), reads back in ag-psd as the same document (groups, blend
 * modes, opacity, effects, adjustment layers, masks, smart objects'
 * files, alpha channels), at the depth asked, every layer's floats in
 * place of its bytes.
 */

initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

const pixels = (width: number, height: number, rgba: number[]) => ({
  width,
  height,
  data: new Uint8ClampedArray(
    Array.from({ length: width * height }, () => rgba).flat(),
  ),
});

/** Floats past what a byte holds: an uneven ramp. */
function floats(width: number, height: number): FloatPicture {
  const data = new Float32Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    data.set(
      [p / (width * height) + 1e-4, 0.333_333, 0.1 + p * 1e-5, 1],
      p * 4,
    );
  }
  return { width, height, data };
}

const W = 20;
const H = 12;

/** What the app has ag-psd write: a PSB when `psb` (past 30,000 px a side). */
function eightBit(psb = false) {
  const written = writePsdUint8Array(
    {
      width: W,
      height: H,
      children: [
        {
          id: 1,
          name: 'Back',
          left: 0,
          top: 0,
          right: W,
          bottom: H,
          imageData: pixels(W, H, [200, 100, 50, 255]),
        },
        {
          name: 'Group',
          opacity: 0.8,
          blendMode: 'multiply',
          children: [
            {
              id: 2,
              name: 'Dot ☀',
              left: 4,
              top: 2,
              right: 12,
              bottom: 10,
              opacity: 0.6,
              blendMode: 'screen',
              hidden: true,
              imageData: pixels(8, 8, [10, 200, 30, 255]),
              effects: {
                dropShadow: [
                  {
                    enabled: true,
                    size: { units: 'Pixels', value: 4 },
                    distance: { units: 'Pixels', value: 3 },
                  },
                ],
              },
              mask: {
                left: 4,
                top: 2,
                right: 12,
                bottom: 10,
                imageData: pixels(8, 8, [128, 128, 128, 255]),
              },
            },
          ],
        },
        {
          name: 'Levels 1',
          adjustment: {
            type: 'levels',
            rgb: {
              shadowInput: 10,
              highlightInput: 245,
              shadowOutput: 0,
              highlightOutput: 255,
              midtoneInput: 1.5,
            },
          },
        },
      ],
      linkedFiles: [
        {
          id: '20953ddb-9391-11ec-b4f1-c15674f50bc4',
          name: 'inside.png',
          type: 'png ',
          data: Uint8Array.of(1, 2, 3),
        },
      ],
      imageData: pixels(W, H, [200, 100, 50, 255]),
    } as never,
    { psb },
  );
  return withPsdChannels(written, [
    { name: 'Saved', data: new Uint8Array(W * H).fill(255) },
  ]);
}

/** What ag-psd reads of a file but its pixels. */
function structure(bytes: Uint8Array) {
  const psd = readPsd(bytes, {
    skipLayerImageData: true,
    skipCompositeImageData: true,
    skipThumbnail: true,
    useImageData: true,
  }) as unknown as Record<string, unknown>;
  const strip = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(strip);
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) {
      return value;
    }
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !['imageData', 'canvas'].includes(key))
        .map(([key, v]) => [key, strip(v)]),
    );
  };
  return {
    bits: psd.bitsPerChannel,
    channels: psd.channels,
    children: strip(psd.children),
    names: (psd.imageResources as Record<string, unknown>)?.alphaChannelNames,
    linked: (psd.linkedFiles as { name: string; data?: Uint8Array }[])?.map(
      (file) => [file.name, [...(file.data ?? [])]],
    ),
  };
}

describe('the app’s Photoshop file made deeper', () => {
  for (const [depth, big, psb] of [
    [16, false, false],
    [32, false, false],
    // A PSD made a PSB (as past 2 GB): its long blocks (lnk2) widened.
    [32, true, false],
    // A PSB ag-psd wrote (past 30,000 px a side) stays one.
    [32, false, true],
  ] as const) {
    const as = big ? ', made a PSB' : psb ? ', from a PSB' : '';
    it(`reads back in ag-psd as the same document at ${depth} bits${as}`, async () => {
      const source = eightBit(psb);
      const blob = await deepenPsd(source, {
        depth,
        big,
        layers: new Map([
          [1, { picture: floats(W, H), left: 0, top: 0 }],
          [2, { picture: floats(8, 8), left: 4, top: 2 }],
        ]),
        composite: floats(W, H),
        alphas: [new Float32Array(W * H).fill(0.25)],
      });
      const deep = new Uint8Array(await blob.arrayBuffer());
      expect(deep[5]).toBe(big || psb ? 2 : 1); // PSB: version 2
      expect(source[5]).toBe(psb ? 2 : 1);
      const before = structure(source);
      const after = structure(deep);
      expect(after.bits).toBe(depth);
      expect({ ...after, bits: before.bits }).toEqual(before);
      // What there was to keep.
      const said = JSON.stringify(before);
      for (const kept of ['Group', 'dropShadow', 'levels', 'mask', 'Saved']) {
        expect(said).toContain(kept);
      }
      expect(before.linked).toEqual([['inside.png', [1, 2, 3]]]);
      // ag-psd reads its pixels at that depth: ours in place of the bytes.
      const read = readPsd(deep, {
        skipThumbnail: true,
        skipCompositeImageData: true,
        useImageData: true,
      }) as unknown as {
        children: { imageData: { data: ArrayLike<number> } }[];
      };
      const back = read.children[0].imageData.data;
      if (depth === 16) {
        expect(back[0]).toBe(Math.round((0 + 1e-4) * 65535));
        expect(back[1]).toBe(Math.round(0.333_333 * 65535));
      } else {
        // Linear light, as Photoshop's 32 bits keep it.
        expect(back[1]).toBeCloseTo(((0.333_333 + 0.055) / 1.055) ** 2.4, 6);
      }
    });
  }
});
