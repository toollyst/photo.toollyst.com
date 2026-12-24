import { type GpuMemory, meterDevice } from './bench-memory';
import { SCREEN_SIDE } from './bench-performance';
import { pictureOf } from './bench-pictures';
import { type Timing, timeRuns } from './bench-timing';
import { reading } from './cache';
import { createCanvas } from './canvas';
import { DEFAULT_OUTPUT, encodePicture } from './encode';
import { copyOf } from './frames';
import { gpuDevice } from './gpu/device';
import type { ScreenTone } from './gpu/screen';
import { chainsOf, pixelsAt } from './pipeline';
import { previewAt } from './previews';
import { drop, openPhoto } from './sources';
import { photos, type Work } from './state';
import { pictureOf as surfacePicture } from './surface';

/*
 * Worker only. What light past white costs (E-09): a slider dragged with
 * the frame cut at white, as an ordinary photo's is, pressed inside it and
 * kept past it; the JPEG of each; and an ordinary JPEG opened while light
 * is looked for in it. For the GPU gates (`bench-gates.ts`) on a Mac's.
 */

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
  const work: Work = { live: () => true, status: () => {} };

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
    /** The photo two stops brighter or near it: a fifth of it past white. */
    const expose = (run: number) => {
      photo.jobs = [
        {
          id: 'step',
          enabled: true,
          layers: [
            {
              id: 'layer',
              kind: 'exposure',
              props: { exposure: 2 + (run % 9) / 100, offset: 0, gamma: 1 },
            },
          ],
        },
      ];
      photo.chains = chainsOf(photo.jobs);
    };
    const dragged = (tone: ScreenTone) =>
      timeRuns(
        async (run) => {
          expose(run);
          const { surface } = await previewAt(photo, 0, work);
          const frame = await reading([surface], () =>
            copyOf(surface, SCREEN_SIDE, tone),
          );
          await device.queue.onSubmittedWorkDone();
          return frame;
        },
        { runs: runs * 10, warmups: 5, after: (frame) => frame.close() },
      );
    const drag = {
      cut: await dragged('cut'),
      pressed: await dragged('pressed'),
      past: await dragged('past'),
    };

    expose(0);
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
      const meter = meterDevice(device);
      try {
        const hdr = await written(true, true);
        return {
          drag,
          jpeg: { ordinary, sdr, hdr },
          memory: meter.read(),
          open,
        };
      } finally {
        meter.stop();
      }
    });
  } finally {
    drop(photo);
    photos.delete(id);
  }
}
