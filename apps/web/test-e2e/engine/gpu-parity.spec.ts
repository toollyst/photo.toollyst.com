import { expect, test } from '../fixtures';
import { start } from './agent';

/*
 * G3 (docs/high-bit-pipeline.md): every layer the GPU engine computes gives
 * what the 8-bit engine gives on an 8-bit picture, within a level of 255
 * (the 8-bit engine rounds once per table, the GPU engine not at all). A
 * layer joins this test by having a GPU renderer.
 */

type Parity = {
  kind?: string;
  max?: number;
  mean?: number;
  over?: number;
  error?: string;
};

type Hook = {
  __photoE2E: {
    layerKinds(): string[];
    parity(kind: string, width: number, height: number): Promise<Parity>;
    parityBlend(width: number, height: number): Promise<Record<string, number>>;
  };
};

test('the GPU engine matches the 8-bit engine, layer by layer (G3)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await start(page);
  const results = await page.evaluate(async () => {
    const hook = (window as unknown as Hook).__photoE2E;
    const out: Record<string, Parity> = {};
    for (const kind of hook.layerKinds()) {
      out[kind] = await hook
        .parity(kind, 1536, 1024)
        .catch((error: unknown) => ({ error: String(error) }));
    }
    return out;
  });
  const ported = Object.entries(results).filter(
    ([, result]) => !result.error?.includes('no GPU renderer'),
  );
  expect(ported.length).toBeGreaterThan(0);
  for (const [kind, result] of ported) {
    expect(result.error, kind).toBeUndefined();
    expect(result.max, kind).toBeLessThanOrEqual(1);
  }
});

test('the GPU engine blends layers as the 8-bit engine does (G3)', async ({
  page,
}) => {
  await start(page);
  const apart = await page.evaluate(() =>
    (window as unknown as Hook).__photoE2E.parityBlend(512, 384),
  );
  // Every mode, at full and part opacity, masked or not, overlay or not,
  // and the mask's path against the exact result at two opacities.
  expect(Object.keys(apart)).toHaveLength(16 * 8 + 2);
  for (const [blend, levels] of Object.entries(apart)) {
    // Through a mask the 8-bit engine rounds three times (up to 2.6
    // levels where little shows); there the exact result is the measure.
    const masked = blend.includes(' masked') && !blend.startsWith('exact');
    expect.soft(levels, blend).toBeLessThanOrEqual(masked ? 3 : 1);
  }
});
