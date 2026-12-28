import {
  fittedToMusic,
  normalizeSlideshowSettings,
  type PrintPhoto,
  type Slide,
  type SlideshowSettings,
  slideAt,
  slideshowLength,
  slideshowSlides,
} from '@photo/doc';
import { writePdf } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  failureSaid,
  type NotDrawn,
  notDrawn,
  notDrawnSaid,
  renderSteps,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { decodeAudio, encodeAudio, mixAudio } from '../../../shared/lib/audio';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import {
  allSaid,
  type Smaller,
  videoSmaller,
} from '../../../shared/lib/smaller';
import {
  encodeVideo,
  type VideoPlan,
  videoSizeFor,
} from '../../../shared/lib/video';
import { saver } from '../../../shared/platform';
import { backdropPhoto, blankPage, printPhoto } from './photo-facts';

/*
 * Lightroom's Slideshow: open photos made into slides by the settings
 * (doc's `slideshowSlides`), each drawn once by the engine, then played
 * through the timeline (`slideAt`: a slide, or two fading) into a video
 * the browser encodes (WebCodecs: H.264, or VP9 where it has no H.264) in
 * an MP4 (the engine's `writeMp4`), with music when given (Lightroom's
 * Slideshow › Music: it fades out at the end, or the slides fit it); or
 * every slide a page of one PDF.
 */

/** Seconds the music fades out over at the slideshow's end. */
const MUSIC_FADE = 2;

let runs = 0;

/** A slide drawn: the engine's layers on a blank slide, as a JPEG. */
async function drawSlide(
  slide: Slide,
  index: number,
  quality: number,
  missing: (layers: NotDrawn[]) => void,
) {
  const blank = await blankPage(slide.width, slide.height, slide.background);
  return renderSteps(
    `slideshow:${runs}:${index}`,
    blank,
    [
      ...slide.steps,
      {
        toolId: 'layer:encode',
        values: { mode: 'quality', format: 'image/jpeg', quality },
      },
    ],
    { missing },
  );
}

/**
 * The slides played into an MP4 `size` big: each frame the slide at its
 * moment, or two mixed.
 */
function slidesVideo(
  slides: readonly ImageBitmap[],
  settings: SlideshowSettings,
  size: { width: number; height: number },
  audio?: VideoPlan['audio'],
): Promise<Blob> {
  const { width, height } = size;
  const { fps } = settings;
  return encodeVideo({
    width,
    height,
    fps,
    quality: settings.quality,
    count: Math.max(
      1,
      Math.ceil(slideshowLength(settings, slides.length) * fps),
    ),
    draw: (f, context) => {
      const { from, to, mix } = slideAt(settings, slides.length, f / fps);
      context.globalAlpha = 1;
      context.drawImage(slides[from], 0, 0, width, height);
      if (to !== null && mix > 0) {
        context.globalAlpha = mix;
        context.drawImage(slides[to], 0, 0, width, height);
      }
    },
    ...(audio ? { audio } : {}),
  });
}

/** The music as the video's sound: from its start, faded out where the slideshow (or it) ends. */
async function musicTrack(
  music: AudioBuffer,
  seconds: number,
  volume: number,
): Promise<VideoPlan['audio']> {
  const end = Math.min(music.duration, seconds);
  const mix = await mixAudio(
    [
      {
        sound: music,
        at: 0,
        from: 0,
        length: end,
        rate: 1,
        volume: volume / 100,
        fadeIn: 0,
        fadeOut: Math.min(MUSIC_FADE, end),
        end,
      },
    ],
    seconds,
  );
  return encodeAudio(mix);
}

/**
 * The open photos as a slideshow by the settings (made whole from what is
 * given): an MP4 video, or one PDF a page a slide. Throws when a photo
 * isn't open or the browser can't make the video.
 */
export async function slideshowPhotos(
  photoIds: readonly string[],
  given: Partial<SlideshowSettings> | SlideshowSettings,
  music?: Blob,
): Promise<{
  blob: Blob;
  name: string;
  slides: number;
  seconds: number;
  /** Set when the device's encoder made the video smaller than the slides, or a layer couldn't be drawn. */
  smaller?: Smaller;
}> {
  if (!photoIds.length) throw new Error('No photos for a slideshow.');
  const asked = normalizeSlideshowSettings(given);
  // A video's music, read first: Fit to Music sets the slides' length.
  const sound =
    music && asked.format === 'video' ? await decodeAudio(music) : null;
  const photos: PrintPhoto[] = [];
  for (const id of photoIds) photos.push(await printPhoto(id));
  const slides = slideshowSlides(asked, photos);
  const settings = sound
    ? fittedToMusic(asked, slides.length, sound.duration)
    : asked;
  runs += 1;
  const shown = [...photoIds, ...(await backdropPhoto(asked.backdrop))];
  const notIn: NotDrawn[] = notDrawn(shown);
  const drawn: Blob[] = [];
  for (const [index, slide] of slides.entries()) {
    drawn.push(
      await drawSlide(
        slide,
        index,
        settings.format === 'pdf' ? settings.quality : 95,
        (layers) => notIn.push(...layers),
      ),
    );
  }
  const missing = notDrawnSaid(notIn, { photos: shown.length > 1 });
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
    return {
      blob,
      name: `${name}.pdf`,
      slides: slides.length,
      seconds,
      ...(missing ? { smaller: missing } : {}),
    };
  }
  const bitmaps = await Promise.all(
    drawn.map((blob) => createImageBitmap(blob)),
  );
  try {
    const audio =
      sound && settings.musicVolume > 0
        ? await musicTrack(sound, seconds, settings.musicVolume)
        : undefined;
    // As large as this device's encoder makes a video, said when smaller.
    const size = await videoSizeFor(
      settings.size,
      settings.fps,
      settings.quality,
    );
    const blob = await slidesVideo(bitmaps, settings, size, audio);
    const smaller = allSaid(
      missing,
      size.width < settings.size.width || size.height < settings.size.height
        ? videoSmaller(settings.size, size)
        : undefined,
    );
    return {
      blob,
      name: `${name}.mp4`,
      slides: slides.length,
      seconds,
      ...(smaller ? { smaller } : {}),
    };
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
  music?: Blob,
) {
  const progress = toast.add({
    type: 'loading',
    title: translate('Making the slideshow…'),
    timeout: 0,
  });
  try {
    const made = await holdingLeave('export', () =>
      slideshowPhotos(photoIds, settings, music),
    );
    if (!(await saver().save(made.blob, made.name))) {
      toast.close(progress);
      return made;
    }
    toast.update(progress, {
      type: made.smaller ? 'info' : 'success',
      title: translate('Slideshow saved'),
      ...(made.smaller ? { description: made.smaller.said } : {}),
      timeout: made.smaller ? 8000 : 4000,
    });
    return made;
  } catch (error) {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t make the slideshow'),
      description: failureSaid(
        error,
        translate(
          'Check that the photos are open, or save it as a PDF, then try again.',
        ),
      ),
      timeout: 6000,
    });
    return null;
  }
}
