import { colorProfile, type Pipe, pcsOfCoded } from '../../src/color/icc';
import { writeIcc } from '../../src/color/icc-file';
import { CMYK_DEFAULT, cmykSpec } from '../../src/color/ink';
import { labOfXyz, xyzOfLab } from '../../src/core/color/color-space';

/**
 * A press's profile as printers' are: its perceptual table brings black up
 * to the darkest its ink goes by itself, its colorimetric one doesn't.
 */
export function realPressFile(): Uint8Array {
  const spec = cmykSpec({ ...CMYK_DEFAULT, dotGain: 30, totalLimit: 240 });
  const exact = spec.tables.B2A0 as Pipe;
  const convert = colorProfile(spec).fromPcs('relative');
  const grid = 17;
  const data = new Float32Array(grid ** 3 * 4);
  let at = 0;
  for (let l = 0; l < grid; l++)
    for (let a = 0; a < grid; a++)
      for (let b = 0; b < grid; b++) {
        const lab = labOfXyz(
          pcsOfCoded(
            'Lab',
            'legacy',
            [l, a, b].map((v) => v / (grid - 1)),
          ),
        );
        const up = xyzOfLab(16 + lab[0] * 0.84, lab[1] * 0.8, lab[2] * 0.8);
        for (const v of convert(up)) data[at++] = v;
      }
  return writeIcc({
    ...spec,
    name: 'Newsprint, 240 % ink',
    tables: {
      ...spec.tables,
      A2B1: spec.tables.A2B0,
      B2A0: { ...exact, clut: { grid: [grid, grid, grid], outputs: 4, data } },
      B2A1: exact,
    },
  });
}
