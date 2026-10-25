import { expect, test } from '../fixtures';
import { gate, gpuTimeout, startWithModels } from './gpu-gates';

/*
 * P7's wiring (docs/high-bit-pipeline.md §5): the photo's pipeline gives,
 * for each layer, exactly what the GPU engine's layer gives (`gpuLayer`:
 * the renderer, laid over its input through its mask at its opacity and
 * blend), as they show, at full size and as a preview (half, scale 0.5).
 * The step is the real one (`computeStep`, `bench-gates.ts`'s
 * `pipeline-parity`). Until the pipeline holds GPU pictures it is the
 * 8-bit engine's, a level or so off, so this fails and is marked so; once
 * the pipeline is wired to the GPU engine it passes, and the mark comes
 * off.
 */

type PipelineParity = { max?: number; half?: number; error?: string };

test('the pipeline gives what the GPU layer gives, layer by layer (P7)', async ({
  page,
}) => {
  test.fail(
    true,
    'The pipeline computes in 8 bits until it is wired to the GPU engine (P7).',
  );
  gpuTimeout(600_000);
  await startWithModels(page);
  const results = await gate<Record<string, PipelineParity>>(
    page,
    'pipeline-parity',
    { width: 768, height: 512 },
  );
  console.log(
    JSON.stringify(
      Object.entries(results).map(([kind, r]) => [
        kind,
        r.max,
        r.half,
        r.error,
      ]),
    ),
  );
  expect(Object.keys(results).length).toBeGreaterThan(0);
  for (const [kind, result] of Object.entries(results)) {
    expect.soft(result.error, kind).toBeUndefined();
    expect.soft(result.max, kind).toBeLessThanOrEqual(255 / 4096);
    expect.soft(result.half, `${kind} at half`).toBeLessThanOrEqual(255 / 4096);
  }
});
