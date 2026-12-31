import { reading } from '../cache';
import { createCanvas } from '../canvas';
import { DEFAULT_OUTPUT, encodePicture } from '../encode';
import { copyOf } from '../frames';
import { gpuDevice } from '../gpu/device';
import type { ScreenTone } from '../gpu/screen';
import { chainsOf, pixelsAt } from '../pipeline';
import { previewAt } from '../screen/previews';
import { drop, openPhoto } from '../sources';
import { photos, type Work } from '../state';
import { pictureOf as surfacePicture } from '../surface';
import { type GpuMemory, meterDevice } from './bench-memory';
import { SCREEN_SIDE } from './bench-performance';
import { pictureOf } from './bench-pictures';
import { type Timing, timeRuns } from './bench-timing';

/*
 * Worker only. What light past white costs (E-09): a slider dragged with
 * the frame cut at white, as an ordinary photo's is, pressed inside it and
 * kept past it; the JPEG of each; and an ordinary JPEG opened while light
 * is looked for in it. For the GPU gates (`bench-gates.ts`) on a Mac's.
 */

/** What meters the device between two calls of `gpuHeld`. */
let meter: ReturnType<typeof meterDevice> | null = null;

/** Starts metering what the GPU holds (`on`), or gives the most it held since. */
export async function gpuHeld(on: boolean): Promise<GpuMemory | null> {
  const held = meter?.read() ?? null;
  meter?.stop();
  meter = on ? meterDevice(await gpuDevice()) : null;
  return held;
}

const work: Work = { live: () => true, status: () => {} };

/**
 * The exposure of `photoId`'s `kind` layer moved again and again (the
 * layer has one: exposure, Camera RAW), each time to the frame a screen
 * gets of the whole photo's preview, in `tone`.
 */
export async function dragTimes({
  photoId,
  kind,
  runs,
  tone = 'past',
}: {
  photoId: string;
  kind: string;
  runs: number;
  tone?: ScreenTone;
}): Promise<Timing> {
  const device = await gpuDevice();
  const photo = photos.get(photoId);
  if (!photo) throw new Error(`No photo "${photoId}".`);
  const { jobs, chains } = photo;
  try {
    return await timeRuns(
      async (run) => {
        photo.jobs = jobs.map((job) => ({
          ...job,
          layers: job.layers.map((layer) =>
            layer.kind === kind
              ? {
                  ...layer,
                  props: {
                    ...layer.props,
                    exposure: Number(layer.props.exposure) + (run % 97) / 1000,
                  },
                }
              : layer,
          ),
        }));
        photo.chains = chainsOf(photo.jobs);
        const { surface } = await previewAt(photo, jobs.length - 1, work);
        const frame = await reading([surface], () =>
          copyOf(surface, SCREEN_SIDE, tone),
        );
        await device.queue.onSubmittedWorkDone();
        return frame;
      },
      { runs, warmups: 3, after: (frame) => frame.close() },
    );
  } finally {
    photo.jobs = jobs;
    photo.chains = chains;
  }
}

export type HdrTimes = {
  /** From an exposure changed to its frame for the screen, on the preview. */
  drag: Record<ScreenTone, Timing>;
  /** Writing a JPEG: of an ordinary photo, an HDR one's SDR picture, and that with its gain map. */
  jpeg: Record<'ordinary' | 'sdr' | 'hdr', Timing & { bytes: number }>;
  /** What the GPU held for the last. */
  memory: GpuMemory;
  /** Opening the ordinary JPEG, light looked for in it or not. */
  open: Record<'looked' | 'plain', Timing>;
};

export async function hdrTimes({
  width,
  height,
  runs,
}: {
  width: number;
  height: number;
  runs: number;
}): Promise<HdrTimes> {
  const device = await gpuDevice();
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(pictureOf(width, height), 0, 0);
  const file = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  const id = 'bench hdr';

  const opened = async (hdr: boolean) => {
    await openPhoto(id, file, undefined, undefined, hdr);
    await device.queue.onSubmittedWorkDone();
    const photo = photos.get(id);
    if (!photo) throw new Error('The bench photo did not open.');
    return photo;
  };
  const open = {
    plain: await timeRuns(() => opened(false), { runs }),
    looked: await timeRuns(() => opened(true), { runs }),
  };

  const photo = await opened(false);
  try {
    // Two stops brighter: a fifth of it or so past white.
    photo.jobs = [
      {
        id: 'step',
        enabled: true,
        layers: [
          {
            id: 'layer',
            kind: 'exposure',
            props: { exposure: 2, offset: 0, gamma: 1 },
          },
        ],
      },
    ];
    photo.chains = chainsOf(photo.jobs);
    const dragged = (tone: ScreenTone) =>
      dragTimes({ photoId: id, kind: 'exposure', runs: runs * 10, tone });
    const drag = {
      cut: await dragged('cut'),
      pressed: await dragged('pressed'),
      past: await dragged('past'),
    };

    const { surface } = await pixelsAt(photo, 0, work);
    const written = async (hdr: boolean, kept: boolean) => {
      let bytes = 0;
      const timing = await timeRuns(
        async () => {
          const { blob } = await encodePicture(
            device,
            surfacePicture(surface),
            { ...DEFAULT_OUTPUT, format: 'image/jpeg', hdr: kept },
            'image/jpeg',
            undefined,
            hdr,
          );
          bytes = blob.size;
        },
        { runs },
      );
      return { ...timing, bytes };
    };
    return await reading([surface], async () => {
      const ordinary = await written(false, false);
      const sdr = await written(true, false);
      await gpuHeld(true);
      const hdr = await written(true, true);
      const memory = (await gpuHeld(false)) as GpuMemory;
      return { drag, jpeg: { ordinary, sdr, hdr }, memory, open };
    });
  } finally {
    drop(photo);
    photos.delete(id);
  }
}
