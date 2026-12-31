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
import { type MediaFile, renderEngine } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  failureSaid,
  type NotDrawn,
  notDrawnSaid,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { encodeAudio } from '../../../shared/lib/audio';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { type Smaller, videoSmaller } from '../../../shared/lib/smaller';
import {
  encodeVideo,
  type VideoPlan,
  videoSizeFor,
} from '../../../shared/lib/video';
import { saver } from '../../../shared/platform';
import { type MadeFiles, type MakeHow, OPEN_ONLY, saidOf } from './make';
import { PageMaker } from './page-maker';
import { backdropOf, printPhotosOf } from './page-photos';
import { pagesFiles } from './print';

/*
 * Lightroom's Slideshow: photos made into slides by the settings
 * (doc's `slideshowSlides`), each drawn once by the engine, then played
 * through the timeline (`slideAt`: a slide, or two fading) into a video
 * the browser encodes (WebCodecs: H.264, or VP9 where it has no H.264) in
 * an MP4 (the engine's `writeMp4`), with music when given (Lightroom's
 * Slideshow › Music: it fades out at the end, or the slides fit it); or
 * every slide a page of one PDF.
 */

/** Seconds the music fades out over at the slideshow's end. */
const MUSIC_FADE = 2;

/** Which photos the slides show: theirs, and the one behind them all. */
type SlidePhotos = { photos: PrintPhoto[]; often: string[] };

/** The slides the photos make. */
export async function slideshowLayout(
  photoIds: readonly string[],
  settings: SlideshowSettings,
): Promise<SlidePhotos & { slides: Slide[] }> {
  if (!photoIds.length) throw new Error('No photos for a slideshow.');
  const photos = await printPhotosOf(photoIds);
  const backdrop = await backdropOf(settings.backdrop);
  const slides = slideshowSlides(
    { ...settings, backdrop: backdrop ? settings.backdrop : null },
    photos,
  );
  return {
    slides,
    photos: backdrop ? [...photos, backdrop] : photos,
    often: backdrop ? [backdrop.id] : [],
  };
}

/** Slides as pictures, drawn as they are first shown and let go of once they are past. */
class SlidePictures {
  private readonly drawn = new Map<number, Promise<ImageBitmap>>();
  readonly missing: NotDrawn[] = [];

  constructor(
    private readonly slides: readonly Slide[],
    private readonly maker: PageMaker,
    private readonly signal?: AbortSignal,
  ) {}

  /** Slide `index`; those before `past` are let go of. */
  at(index: number, past: number): Promise<ImageBitmap> {
    for (const [each, picture] of this.drawn) {
      if (each >= past) continue;
      this.drawn.delete(each);
      picture.then((bitmap) => bitmap.close()).catch(() => {});
    }
    let picture = this.drawn.get(index);
    if (!picture) {
      picture = this.maker.draw(
        this.slides[index],
        (on) => {
          this.missing.push(...on.missing);
          return on.picture();
        },
        this.signal,
      );
      this.drawn.set(index, picture);
    }
    return picture;
  }

  close() {
    for (const picture of this.drawn.values()) {
      picture.then((bitmap) => bitmap.close()).catch(() => {});
    }
    this.drawn.clear();
  }
}

/**
 * The slides played into an MP4 `size` big: each frame the slide at its
 * moment, or two mixed, on the slides' own pixels.
 */
function slidesVideo(
  pictures: SlidePictures,
  count: number,
  settings: SlideshowSettings,
  size: { width: number; height: number },
  audio: VideoPlan['audio'],
  { signal, onDone }: Pick<MakeHow, 'signal' | 'onDone'>,
): Promise<Blob> {
  const { width, height } = size;
  const { fps } = settings;
  let told = -1;
  return encodeVideo({
    width,
    height,
    fps,
    quality: settings.quality,
    count: Math.max(1, Math.ceil(slideshowLength(settings, count) * fps)),
    draw: async (f, context) => {
      signal?.throwIfAborted();
      const { from, to, mix } = slideAt(settings, count, f / fps);
      if (from !== told) {
        told = from;
        onDone?.(from, count);
      }
      context.globalAlpha = 1;
      context.drawImage(await pictures.at(from, from), 0, 0, width, height);
      if (to !== null && mix > 0) {
        context.globalAlpha = mix;
        context.drawImage(await pictures.at(to, from), 0, 0, width, height);
      }
    },
    ...(audio ? { audio } : {}),
  });
}

/** What `use` makes of the music's file, open until then. Throws when there is no sound in it. */
async function withMusic<T>(
  music: Blob,
  use: (file: MediaFile) => T | Promise<T>,
): Promise<T> {
  const file = await renderEngine.openMedia(music);
  try {
    if (!file.info.sound) throw new Error('There is no sound in this file.');
    return await use(file);
  } finally {
    file.close();
  }
}

/** The music as the video's sound: from its start, faded out where the slideshow (or it) ends. */
const musicTrack = (
  music: Blob,
  seconds: number,
  volume: number,
  signal?: AbortSignal,
): Promise<VideoPlan['audio']> =>
  withMusic(music, async (file) => {
    const end = Math.min(file.info.duration, seconds);
    const piece = {
      at: 0,
      from: 0,
      length: end,
      rate: 1,
      keepsPitch: true,
      volume: volume / 100,
      fadeIn: 0,
      fadeOut: Math.min(MUSIC_FADE, end),
      end,
    };
    const mix = renderEngine.mixMedia([{ file, piece }]);
    try {
      return await encodeAudio(mix, seconds, signal);
    } finally {
      mix.close();
    }
  });

/** What came of a slideshow: its file, and how long it plays. */
export type MadeSlideshow = MadeFiles & { seconds: number };

/**
 * The photos as a slideshow by the settings (made whole from what is
 * given): an MP4 video, or one PDF a page a slide. Throws when a photo
 * can't be read or the browser can't make the video.
 */
export async function slideshowFiles(
  photoIds: readonly string[],
  given: Partial<SlideshowSettings> | SlideshowSettings,
  music?: Blob,
  how: MakeHow = OPEN_ONLY,
): Promise<MadeSlideshow> {
  const asked = normalizeSlideshowSettings(given);
  // A video's music, read first: Fit to Music sets the slides' length.
  const plays =
    music && asked.format === 'video'
      ? await withMusic(music, ({ info }) => info.duration)
      : null;
  const { slides, photos, often } = await slideshowLayout(photoIds, asked);
  const settings =
    plays === null ? asked : fittedToMusic(asked, slides.length, plays);
  const name = photoIds.length === 1 ? photos[0].facts.name : 'Slideshow';
  const seconds = slideshowLength(settings, slides.length);
  const several = photos.length > 1;
  const { width, height } = settings.size;
  if (settings.format === 'pdf') {
    // 96 pixels an inch: 0.75 points a pixel.
    const points = { width: width * 0.75, height: height * 0.75 };
    const { quality } = settings;
    const written = {
      toolId: 'layer:encode',
      values: { mode: 'quality', format: 'image/jpeg', quality },
    };
    const pages = slides.map((slide) => ({
      ...slide,
      points,
      slots: [],
      steps: [...slide.steps, written],
    }));
    return {
      ...(await pagesFiles(pages, photos, 'pdf', name, how, often)),
      seconds,
    };
  }
  // As large as this device's encoder makes a video, said when smaller.
  const size = await videoSizeFor(
    settings.size,
    settings.fps,
    settings.quality,
  );
  const audio =
    music && settings.musicVolume > 0
      ? await musicTrack(music, seconds, settings.musicVolume, how.signal)
      : undefined;
  const maker = new PageMaker(photos, how.photoOf, false, often);
  const pictures = new SlidePictures(slides, maker, how.signal);
  try {
    const blob = await slidesVideo(
      pictures,
      slides.length,
      settings,
      size,
      audio,
      how,
    );
    return {
      files: [{ name: `${name}.mp4`, blob }],
      name,
      pages: slides.length,
      seconds,
      ...saidOf(
        notDrawnSaid(pictures.missing, { photos: several }),
        size.width < width || size.height < height
          ? videoSmaller(settings.size, size)
          : undefined,
      ),
    };
  } finally {
    pictures.close();
    maker.close();
  }
}

/** The open photos' slideshow as one file. */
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
  const { files, pages, seconds, smaller } = await slideshowFiles(
    photoIds,
    given,
    music,
  );
  return {
    ...files[0],
    slides: pages,
    seconds,
    ...(smaller ? { smaller } : {}),
  };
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
