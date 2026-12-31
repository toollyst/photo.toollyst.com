import type { Plane } from '../../core/pixels/spill-plane';
import {
  gridOfPicture,
  gridOfPlane,
  rowsInMemory,
  rowsSpilled,
} from '../../render/gpu/bands';
import { BUFFER, MAP_READ } from '../../render/gpu/flags';
import { WGSL_F64, WGSL_GRAY601_D } from '../../render/gpu/math/f64';
import { gridOfPhoto, type OtherPhoto } from '../../render/gpu/other-photo';
import { computePipeline } from '../../render/gpu/pass';
import {
  closePicture,
  newPicture,
  type Picture,
} from '../../render/gpu/picture';
import type { GpuContext, GpuRenderer } from '../../render/gpu/renderer';
import {
  type Sizer,
  sizedPicture,
  sizer,
} from '../../render/gpu/resample-filter';
import { planeOfPicture } from '../../render/gpu/tiles';
import { memoryBudget } from '../../render/memory-budget';
import { mergeHeld, tellBanded } from '../../render/merge-hold';
import { scratchFree, spilling } from '../../render/spill-work';
import type { PropsOf } from '../../schema';
import type { Warp } from '../../stack/align';
import { stackWork } from '../../stack/budget';
import { ALIGN_SIDE, scaled } from './align-size';
import {
  type CameraPhoto,
  cameraPhotos,
  LIGHT,
  lightMeasured,
  smallCopy,
} from './light-gpu';
import { shotsLinedUp } from './line-up';
import { type GpuShot, mergeOn, type ShotSizing } from './merge-gpu';
import type { stack } from './spec';

/*
 * Worker only. Stacking photos on the GPU engine (`render.ts`): each photo
 * at this photo's size as the 8-bit layer's canvas draws it (Photoshop's
 * bicubic), lined up by an affine warp found on small copies on the CPU
 * (`stack/align.ts`: a photo a file worker, all at once, while the GPU
 * sizes the photos), then lined up and merged on the GPU (`merge-gpu.ts`:
 * exposure fusion, focus stacking, median, mean, lighten, darken), in
 * floats, light past white kept. At this photo's size (one texture holds
 * it, and so each photo sized to it); what the merge holds meanwhile is
 * weighed against the engine's memory budget first (`stack/budget.ts`):
 * within it, whole on the GPU; past it, a band at a time with the rest on
 * the disk's scratch (`render/gpu/bands.ts`: the same passes, the same
 * pixels).
 */

/**
 * Each pixel's gray, `0.299 r + 0.587 g + 0.114 b` worked out in doubles
 * and stored as a float, as JavaScript does (`f64.ts`'s `gray601_f32`):
 * the same bits, read back a float a pixel, not four.
 */
const GRAY = /* wgsl */ `
${WGSL_F64}
${WGSL_GRAY601_D}
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> gray: array<f32>;
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(picture);
  if (id.x >= size.x || id.y >= size.y) { return; }
  gray[id.y * size.x + id.x] = gray601_f32(textureLoad(picture, vec2i(id.xy), 0).rgb);
}
`;

/** Gray floats of `picture` at `width` × `height` (`grayOf`), worked out on the GPU. */
export async function grayAt(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
): Promise<Float32Array> {
  const sized = sizedPicture(device, picture, width, height);
  const bytes = width * height * 4;
  const gray = device.createBuffer({
    size: bytes,
    usage: BUFFER.STORAGE | BUFFER.COPY_SRC,
  });
  const read = device.createBuffer({
    size: bytes,
    usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
  });
  try {
    const pipeline = computePipeline(device, 'gray', GRAY);
    const encoder = device.createCommandEncoder({ label: 'gray' });
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: sized.texture.createView() },
          { binding: 1, resource: { buffer: gray } },
        ],
      }),
    );
    pass.dispatchWorkgroups(Math.ceil(width / 16), Math.ceil(height / 16));
    pass.end();
    encoder.copyBufferToBuffer(gray, 0, read, 0, bytes);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(MAP_READ);
    return new Float32Array(read.getMappedRange().slice(0));
  } finally {
    if (sized !== picture) closePicture(device, sized);
    gray.destroy();
    read.destroy();
  }
}

export const gpuStack: GpuRenderer<typeof stack.props> = async (
  input,
  props,
  context,
) => {
  if (props.mode !== LIGHT) {
    const others = props.photos
      .map((id) => context.photo(id))
      .filter((shot) => shot !== null);
    return mergedOf(input, props, context, others);
  }
  // The light of a RAW is in the camera's data, not in the picture it opened as.
  const cameraOf = cameraPhotos(
    context.device,
    input,
    props.cameras,
    context.scale,
  );
  const cameras = new Set<CameraPhoto>();
  const others: OtherPhoto[] = [];
  try {
    for (const id of props.photos) {
      const camera = await cameraOf(id);
      if (camera) cameras.add(camera);
      const shot = camera ?? context.photo(id);
      if (shot) others.push(shot);
    }
    return await mergedOf(input, props, context, others, cameras);
  } finally {
    for (const camera of cameras) camera.close();
  }
};

/** The merge of `input` and `others`; `cameras`: those of them read from camera data. */
async function mergedOf(
  input: Picture,
  props: PropsOf<typeof stack.props>,
  { device, status, progress, check, scale }: GpuContext,
  others: OtherPhoto[],
  cameras: ReadonlySet<OtherPhoto> = new Set(),
): Promise<Picture> {
  const { width, height } = input;
  if (!others.length) return input;
  const mode = String(props.mode);
  // At this photo's size, never shrunk; past the memory budget, a band at
  // a time on the disk's scratch, and said so before any photo is read
  // when the disk has no room.
  const { spill, kept } = stackWork(
    { width, height },
    [input, ...others],
    mode,
    memoryBudget(),
    scratchFree(),
    others.filter((other) => cameras.has(other)),
  );
  status('Merging photos…');
  const small = Math.min(1, ALIGN_SIDE / Math.max(width, height));
  const sw = Math.max(8, Math.round(width * small));
  const sh = Math.max(8, Math.round(height * small));
  // The warps that line the others up with this photo, found on small
  // copies (none: as it is), each photo on a file worker as soon as its
  // copy is read off the GPU, while the GPU sizes the photos and merges
  // those already lined up; found on copies of the same size, so each
  // scales up whole.
  let warps: Promise<Warp | null>[] = others.map(async () => null);
  let light: ReturnType<typeof lightMeasured> | null = null;
  if (props.align || mode === LIGHT) {
    const lineUp = props.align
      ? shotsLinedUp(input, sw, sh, (picture) =>
          grayAt(device, picture, sw, sh),
        )
      : async () => async () => null;
    /** Merging their light: each shot's small copy, to measure it. */
    const copy = async (picture: Picture) =>
      mode === LIGHT ? smallCopy(device, picture, sw, sh) : new Float32Array(0);
    // Past the budget, one photo put up at a time to be made small.
    let turn: Promise<unknown> = Promise.resolve();
    const readOther = (other: OtherPhoto) => {
      const made = async () => {
        try {
          const picture = await other.picture();
          return { copied: await copy(picture), lined: await lineUp(picture) };
        } finally {
          if (spill) other.letGo();
        }
      };
      if (!spill) return made();
      const mine = turn.then(made);
      turn = mine.catch(() => {});
      return mine;
    };
    const read = others.map(readOther);
    const found = read.map(async (other) => (await other).lined());
    warps = found.map(async (warp) => {
      const small = await warp;
      return small && scaled(small, width / sw);
    });
    if (mode === LIGHT) {
      light = lightMeasured(
        [copy(input), ...read.map(async (other) => (await other).copied)],
        found,
        others.map((other) => cameras.has(other)),
        props.cameras.find((camera) => camera.photo === ''),
        sw,
        sh,
      );
      light.catch(() => {});
    }
  }
  // Waited on in the merge; a failure is told there, never unheard.
  for (const warp of warps) warp.catch(() => {});
  // How far: each photo lined up (when they are), and each merged.
  const total = (props.align ? others.length : 0) + others.length + 1;
  let lined = 0;
  let merging = 0;
  const tell = () => progress?.(lined + merging, total);
  if (props.align) {
    for (const warp of warps) {
      warp.then(
        () => {
          lined++;
          tell();
        },
        () => {},
      );
    }
  }
  // Each piece put up (a shot, a band, a group): told once the GPU has
  // done it, and the next put up only once the one before is done, so the
  // GPU's queue holds two pieces, not the whole merge (the GPU never waits:
  // the next is there), and a merge no longer wanted (a value changed
  // under a full-size pass) stops there, its pieces let go, and the edit
  // after it does not wait behind it.
  let ahead: Promise<unknown> = Promise.resolve();
  const merged = async (done: number, of: number) => {
    check?.();
    const now = device.queue.onSubmittedWorkDone().then(
      () => {
        merging = (done / of) * (others.length + 1);
        tell();
      },
      // A lost device is told by what waits on the merge.
      () => {},
    );
    await ahead;
    ahead = now;
    check?.();
  };
  await mergeHeld(scale);
  check?.();
  const output = newPicture(device, width, height);
  try {
    if (spill) {
      await spilling('Merging these photos', input, spill, async (pool) => {
        const rows = rowsSpilled(device, pool);
        const side = device.limits.maxTextureDimension2D;
        const shots: GpuShot[] = [{ image: gridOfPicture(input), warp: null }];
        const planes: Plane[] = [];
        try {
          for (const other of others) {
            // Read a band of rows at a time where the engine keeps it: on
            // the GPU as it is, off the scratch only those rows; a shot of another size is put up
            // alone and sized in parts, into the pool.
            let image = gridOfPhoto(other, pool);
            if (
              other.width !== width ||
              other.height !== height ||
              cameras.has(other)
            ) {
              try {
                const plane = await planeOfPicture(
                  device,
                  await other.picture(),
                  width,
                  height,
                  pool,
                  { side },
                );
                planes.push(plane);
                image = gridOfPlane(plane);
              } finally {
                other.letGo();
              }
            }
            shots.push({ image, warp: warps[shots.length - 1] });
          }
          await mergeOn(
            rows,
            shots,
            mode,
            gridOfPicture(output),
            merged,
            false,
            light,
          );
          tellBanded();
        } finally {
          for (const plane of planes) plane.close();
        }
      });
      return output;
    }
    const rows = rowsInMemory(device);
    const shots: GpuShot[] = [{ image: gridOfPicture(input), warp: null }];
    const sizers: Sizer[] = [];
    // Within the budget, every photo on the GPU at once.
    const pictures = await Promise.all(others.map((other) => other.picture()));
    for (const other of pictures) {
      const warp = warps[shots.length - 1];
      if (other.width === width && other.height === height) {
        shots.push({ image: gridOfPicture(other), warp });
        continue;
      }
      // Sized when it is used, and let go after: never every shot sized
      // at once.
      let bands: Sizer | null = null;
      const image: ShotSizing = {
        whole: () => ({
          ...gridOfPicture(sizedPicture(device, other, width, height)),
          owned: true,
        }),
        rows: (top, bottom) => {
          if (!bands) {
            bands = sizer(device, other, width, height);
            sizers.push(bands);
          }
          const part = bands.rows(top, bottom + 1);
          return {
            texture: part.texture,
            done: () => closePicture(device, part),
          };
        },
      };
      shots.push({ image, warp });
    }
    try {
      await mergeOn(
        rows,
        shots,
        mode,
        gridOfPicture(output),
        merged,
        kept,
        light,
      );
    } finally {
      for (const bands of sizers) bands.close();
    }
    return output;
  } catch (error) {
    closePicture(device, output);
    throw error;
  }
}
