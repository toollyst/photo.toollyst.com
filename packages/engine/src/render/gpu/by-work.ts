import { rowBands } from '../../core/pixels/picture-tiles';
import { BUFFER } from './flags';
import { computePipeline, WORKGROUP } from './pass';
import type { Picture } from './picture';

/*
 * Worker only. A pass over a whole picture asked of the GPU a band of rows
 * at a time, each band a submit of its own, cut by the work in it: how
 * many pixels it reads. A pass that reads hundreds for each it makes holds
 * the GPU for a tenth of a second and more at 24 MP in one go, and
 * whatever else is drawn on it waits (a slider, the page); and a slower
 * GPU is thought hung. Not by memory: the picture is on the GPU whole
 * (`bands.ts` is for work past it). Each pixel works from its own place in
 * the picture, so the bands make the same floats as one pass.
 */

/** The most pixels one submit reads. */
const MOST_READS = 1e9;
/** The most pixels one submit goes over, however little it does at each. */
const MOST_PIXELS = 12e6;

/** What a pass does for each row it makes: the pixels it reads in all, and how many it goes over (made, or of its input). */
export type RowWork = { reads: number; pixels: number };

/** Rows `y` on, `rows` of them, each band whole workgroups of rows and no more work than one submit may be (`most` reads, and a pixel gone over as so many). */
export const workBands = (
  height: number,
  { reads, pixels }: RowWork,
  most = MOST_READS,
) =>
  rowBands(
    Math.ceil(height / WORKGROUP),
    WORKGROUP * Math.max(reads, pixels * (MOST_READS / MOST_PIXELS)),
    most,
  ).map(({ y, rows }) => ({
    y: y * WORKGROUP,
    rows: Math.min(rows * WORKGROUP, height - y * WORKGROUP),
  }));

let most = MOST_READS;

/** For a test: a submit reads no more than this many pixels, so a small picture is cut as a large one is; null as it is. */
export function readAtMost(reads: number | null) {
  most = reads ?? MOST_READS;
}

export type WorkPass = {
  /** A name for errors and GPU debugging. */
  name: string;
  /**
   * WGSL: its own bindings from 2 on, in the order given with each run,
   * and `main`, a workgroup of 16 × 16 pixels of `output`, its first row
   * `band.x`.
   */
  code: string;
};

const WGSL_BAND = /* wgsl */ `
@group(0) @binding(0) var<uniform> band: vec4u;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
`;

/** Every pixel of `output` by `pass`, a band at a time (`workBands`). */
export function runByWork(
  device: GPUDevice,
  { name, code }: WorkPass,
  output: Picture,
  work: RowWork,
  given: (Picture | GPUBuffer)[],
) {
  const { queue } = device;
  const band = device.createBuffer({
    size: 16,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  });
  try {
    const pipeline = computePipeline(device, name, `${WGSL_BAND}${code}`);
    const group = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: band } },
        { binding: 1, resource: output.texture.createView() },
        ...given.map((each, i) => ({
          binding: 2 + i,
          resource:
            'texture' in each ? each.texture.createView() : { buffer: each },
        })),
      ],
    });
    for (const { y, rows } of workBands(output.height, work, most)) {
      queue.writeBuffer(band, 0, Uint32Array.of(y, 0, 0, 0));
      const encoder = device.createCommandEncoder({ label: name });
      const compute = encoder.beginComputePass();
      compute.setPipeline(pipeline);
      compute.setBindGroup(0, group);
      compute.dispatchWorkgroups(
        Math.ceil(output.width / WORKGROUP),
        Math.ceil(rows / WORKGROUP),
      );
      compute.end();
      queue.submit([encoder.finish()]);
    }
  } finally {
    band.destroy();
  }
}
