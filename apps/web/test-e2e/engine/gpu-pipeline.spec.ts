import { expect, test } from '../fixtures';
import { gate, gpuTimeout, startWithModels } from './gpu-gates';

/*
 * P7's wiring (docs/high-bit-pipeline.md §5): the photo's pipeline gives,
 * for each layer, exactly what the GPU engine's layer gives (`gpuLayer`:
 * the renderer, laid over its input through its mask at its opacity and
 * blend), as they show, at full size and as a preview (half, scale 0.5).
 * The step is the real one (`computeStep`, `bench-gates.ts`'s
 * `pipeline-parity`), the pipeline wired to the GPU engine (P7).
 */

// The models' files are about 490 MB.
test.use({ diskProfile: true });

type PipelineParity = { max?: number; half?: number; error?: string };

test('the pipeline gives what the GPU layer gives, layer by layer (P7)', async ({
  page,
}) => {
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
