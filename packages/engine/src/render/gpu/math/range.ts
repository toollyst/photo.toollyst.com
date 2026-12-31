import { BUFFER, MAP_READ } from '../flags';
import type { Picture } from '../picture';

/*
 * Worker only. The least and greatest value of each channel over a
 * picture, exactly: each workgroup finds its share's in its own memory,
 * and the CPU takes the least and greatest of the shares. For a filter
 * that spreads what it made over 0–255 (the gallery's noise).
 */

const WORKGROUP = 256;
const MOST_WORKGROUPS = 512;

const WGSL = /* wgsl */ `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> shares: array<vec4f>;
var<workgroup> lows: array<vec4f, ${WORKGROUP}>;
var<workgroup> highs: array<vec4f, ${WORKGROUP}>;

@compute @workgroup_size(${WORKGROUP})
fn main(
  @builtin(local_invocation_index) index: u32,
  @builtin(workgroup_id) group: vec3u,
  @builtin(num_workgroups) groups: vec3u,
) {
  let size = textureDimensions(input);
  let total = size.x * size.y;
  var low = vec4f(3.4e38);
  var high = vec4f(-3.4e38);
  for (var p = group.x * ${WORKGROUP}u + index; p < total; p += groups.x * ${WORKGROUP}u) {
    let v = textureLoad(input, vec2u(p % size.x, p / size.x), 0);
    low = min(low, v);
    high = max(high, v);
  }
  lows[index] = low;
  highs[index] = high;
  workgroupBarrier();
  for (var half = ${WORKGROUP / 2}u; half > 0u; half = half / 2u) {
    if (index < half) {
      lows[index] = min(lows[index], lows[index + half]);
      highs[index] = max(highs[index], highs[index + half]);
    }
    workgroupBarrier();
  }
  if (index == 0u) {
    shares[group.x * 2u] = lows[0];
    shares[group.x * 2u + 1u] = highs[0];
  }
}
`;

const pipelines = new WeakMap<GPUDevice, GPUComputePipeline>();

function pipelineOf(device: GPUDevice): GPUComputePipeline {
  let pipeline = pipelines.get(device);
  if (!pipeline) {
    pipeline = device.createComputePipeline({
      label: 'range',
      layout: 'auto',
      compute: {
        module: device.createShaderModule({ label: 'range', code: WGSL }),
        entryPoint: 'main',
      },
    });
    pipelines.set(device, pipeline);
  }
  return pipeline;
}

/** Each channel's least and greatest value over `picture`. */
export async function rangeOf(
  device: GPUDevice,
  picture: Picture,
): Promise<{ low: number[]; high: number[] }> {
  const groups = Math.max(
    1,
    Math.min(
      MOST_WORKGROUPS,
      Math.ceil((picture.width * picture.height) / WORKGROUP),
    ),
  );
  const bytes = groups * 32;
  const shares = device.createBuffer({
    size: bytes,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
  });
  const read = device.createBuffer({
    size: bytes,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  const pipeline = pipelineOf(device);
  const encoder = device.createCommandEncoder({ label: 'range' });
  const compute = encoder.beginComputePass();
  compute.setPipeline(pipeline);
  compute.setBindGroup(
    0,
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: picture.texture.createView() },
        { binding: 1, resource: { buffer: shares } },
      ],
    }),
  );
  compute.dispatchWorkgroups(groups);
  compute.end();
  encoder.copyBufferToBuffer(shares, 0, read, 0, bytes);
  device.queue.submit([encoder.finish()]);
  await read.mapAsync(MAP_READ);
  const found = new Float32Array(read.getMappedRange().slice(0));
  read.unmap();
  read.destroy();
  shares.destroy();
  const low = [
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  ];
  const high = low.map(() => Number.NEGATIVE_INFINITY);
  for (let g = 0; g < groups; g++) {
    for (let c = 0; c < 4; c++) {
      low[c] = Math.min(low[c], found[g * 8 + c]);
      high[c] = Math.max(high[c], found[g * 8 + 4 + c]);
    }
  }
  return { low, high };
}
