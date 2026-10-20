import {
  normalizeSlideshowSettings,
  type PrintPhoto,
  type Slide,
  type SlideshowSettings,
  slideAt,
  slideshowLength,
  slideshowSlides,
} from '@photo/doc';
import {
  type Mp4Codec,
  type Mp4Frame,
  writeMp4,
  writePdf,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { renderSteps } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { saver } from '../../../shared/platform';
import { blankPage, printPhoto } from './photo-facts';

/*
 * Lightroom's Slideshow: open photos made into slides by the settings
 * (doc's `slideshowSlides`), each drawn once by the engine, then played
 * through the timeline (`slideAt`: a slide, or two fading) into a video
 * the browser encodes (WebCodecs: H.264, or VP9 where it has no H.264) in
 * an MP4 (the engine's `writeMp4`); or every slide a page of one PDF.
 */

let runs = 0;

/** A slide drawn: the engine's layers on a blank slide, as a JPEG. */
async function drawSlide(slide: Slide, index: number, quality: number) {
  const blank = await blankPage(slide.width, slide.height, slide.background);
  return renderSteps(`slideshow:${runs}:${index}`, blank, [
    ...slide.steps,
    {
      toolId: 'layer:encode',
      values: { mode: 'quality', format: 'image/jpeg', quality },
    },
  ]);
}

type Codec = { codec: Mp4Codec; config: VideoEncoderConfig };

/** The first codec this browser encodes at the size: H.264, then VP9. */
async function pickCodec(
  width: number,
  height: number,
  fps: number,
  quality: number,
): Promise<Codec> {
  if (typeof VideoEncoder === 'undefined') {
    throw new Error('This browser can’t make videos.');
  }
  // Bits a pixel a frame, from 0.02 to 0.3.
  const bitrate = Math.round(
    width * height * fps * (0.02 + (0.28 * quality) / 100),
  );
  const common = { width, height, framerate: fps, bitrate };
  const tries: Codec[] = [
    {
      codec: 'avc',
      config: { ...common, codec: 'avc1.640033', avc: { format: 'avc' } },
    },
    { codec: 'vp9', config: { ...common, codec: 'vp09.00.50.08' } },
  ];
  for (const each of tries) {
    const support = await VideoEncoder.isConfigSupported(each.config).catch(
      () => null,
    );
    if (support?.supported) return each;
  }
  throw new Error('This browser can’t make videos of this size.');
}

/** The slides played into an MP4: each frame the slide at its moment, or two mixed. */
async function encodeVideo(
  slides: readonly ImageBitmap[],
  settings: SlideshowSettings,
): Promise<Blob> {
  const { width, height } = settings.size;
  const { fps } = settings;
  const picked = await pickCodec(width, height, fps, settings.quality);
  const frames: Mp4Frame[] = [];
  let description: Uint8Array | undefined;
  let failed: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, key: chunk.type === 'key' });
      const given = meta?.decoderConfig?.description;
      if (given && !description) {
        description = (
          ArrayBuffer.isView(given)
            ? new Uint8Array(given.buffer, given.byteOffset, given.byteLength)
            : new Uint8Array(given)
        ).slice();
      }
    },
    error: (error) => {
      failed = error instanceof Error ? error : new Error(String(error));
    },
  });
  encoder.configure(picked.config);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2D canvas to make a video on.');
  const count = Math.max(
    1,
    Math.ceil(slideshowLength(settings, slides.length) * fps),
  );
  const tick = 1_000_000 / fps;
  for (let f = 0; f < count; f++) {
    if (failed) break;
    const { from, to, mix } = slideAt(settings, slides.length, f / fps);
    context.globalAlpha = 1;
    context.drawImage(slides[from], 0, 0, width, height);
    if (to !== null && mix > 0) {
      context.globalAlpha = mix;
      context.drawImage(slides[to], 0, 0, width, height);
    }
    const frame = new VideoFrame(canvas, {
      timestamp: Math.round(f * tick),
      duration: Math.round(tick),
    });
    // A key frame every two seconds, for seeking.
    encoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
    frame.close();
    while (encoder.encodeQueueSize > 4) {
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
  }
  await encoder.flush().catch(() => undefined);
  encoder.close();
  if (failed) throw failed;
  const file = writeMp4({
    codec: picked.codec,
    width,
    height,
    fps,
    description,
    vp9: { profile: 0, level: 50 },
    frames,
  });
  return new Blob([file], { type: 'video/mp4' });
}

/**
 * The open photos as a slideshow by the settings (made whole from what is
 * given): an MP4 video, or one PDF a page a slide. Throws when a photo
 * isn't open or the browser can't make the video.
 */
export async function slideshowPhotos(
  photoIds: readonly string[],
  given: Partial<SlideshowSettings> | SlideshowSettings,
): Promise<{ blob: Blob; name: string; slides: number; seconds: number }> {
  if (!photoIds.length) throw new Error('No photos for a slideshow.');
  const settings = normalizeSlideshowSettings(given);
  const photos: PrintPhoto[] = [];
  for (const id of photoIds) photos.push(await printPhoto(id));
  const slides = slideshowSlides(settings, photos);
  runs += 1;
  const drawn: Blob[] = [];
  for (const [index, slide] of slides.entries()) {
    drawn.push(
      await drawSlide(
        slide,
        index,
        settings.format === 'pdf' ? settings.quality : 95,
      ),
    );
  }
  const name = photos.length === 1 ? photos[0].facts.name : 'Slideshow';
  const seconds = slideshowLength(settings, slides.length);
  if (settings.format === 'pdf') {
    // 96 pixels an inch: 0.75 points a pixel.
    const points = {
      width: settings.size.width * 0.75,
      height: settings.size.height * 0.75,
    };
    const blob = writePdf(
      await Promise.all(
        drawn.map(async (jpeg) => ({
          image: {
            jpeg: new Uint8Array(await jpeg.arrayBuffer()),
            width: settings.size.width,
            height: settings.size.height,
          },
          place: {
            pageWidth: points.width,
            pageHeight: points.height,
            x: 0,
            y: 0,
            ...points,
          },
        })),
      ),
    );
    return { blob, name: `${name}.pdf`, slides: slides.length, seconds };
  }
  const bitmaps = await Promise.all(
    drawn.map((blob) => createImageBitmap(blob)),
  );
  try {
    const blob = await encodeVideo(bitmaps, settings);
    return { blob, name: `${name}.mp4`, slides: slides.length, seconds };
  } finally {
    for (const bitmap of bitmaps) bitmap.close();
  }
}

/**
 * Makes the slideshow and saves it, saying how it went; the slideshow, or
 * null when it failed.
 */
export async function downloadSlideshow(
  photoIds: readonly string[],
  settings: Partial<SlideshowSettings> | SlideshowSettings,
) {
  const progress = toast.add({
    type: 'loading',
    title: translate('Making the slideshow…'),
    timeout: 0,
  });
  try {
    const made = await holdingLeave('export', () =>
      slideshowPhotos(photoIds, settings),
    );
    saver().save(made.blob, made.name);
    toast.update(progress, {
      type: 'success',
      title: translate('Slideshow saved'),
      timeout: 4000,
    });
    return made;
  } catch {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t make the slideshow'),
      description: translate(
        'Check that the photos are open, or save it as a PDF, then try again.',
      ),
      timeout: 6000,
    });
    return null;
  }
}
