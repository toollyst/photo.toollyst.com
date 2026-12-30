'use client';

import { type PartPicture, renderEngine } from '@photo/engine';
import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  forgetPart,
  type ShownPart,
  useSeenThrough,
  useShownPart,
} from '../../../entities/photo';
import { Image } from '../../../shared/host';
import { cn } from '../../../shared/lib/utils';
import { pixelsFrom } from '../lib/pixels';
import { madeFrom } from '../lib/stage-of';
import { screenZoom } from '../lib/view';
import { forgetShownPixels, noteShownPixels } from '../model/shown-pixels';

/** Pixels for the stage. */
type Pixels = {
  bitmap: ImageBitmap;
  /** Whoever gave them keeps them: the stage doesn't close them. */
  kept?: boolean;
};

/** A picture of the photo the window has, or asks for itself. */
export type StagePicture = {
  /** What it is of: the next of the same is drawn in its place. */
  key: string;
  /** Another each time its pixels are. */
  version: string;
  /** It, at most `side` on its long side, as a frame of the worker's is; left out where `part` is all there is. Steady while the version is. */
  at?: (side: number) => Promise<Pixels>;
  /** What of it is on the stage, in the photo's own pixels, drawn over it. */
  part?: PartPicture;
};

/** A photo's picture, by what it was made from (a step's chain, or `source`). */
type PictureOf = { photoId: string; chain: string };

/**
 * Something the stage can show: a file by URL, pixels that live in the
 * render worker, fetched by photo and frame key, or the window's own.
 */
export type StageImage = {
  width: number;
  height: number;
  thumbUrl?: string;
  url?: string;
  /** Which of a photo's pictures the file is. */
  of?: PictureOf;
  frame?: {
    photoId: string;
    key: string;
    version: string;
    /** A step's quick preview, until its full-size result is ready. */
    preview?: boolean;
    /**
     * Shown with the photo itself, not as it: the engine isn't told what of
     * it is on the stage.
     */
    beside?: boolean;
  };
  picture?: StagePicture;
};

/** The part of the picture on screen, in CSS pixels of its displayed size. */
type StageClip = { x: number; y: number; width: number; height: number };

type StageLayerProps = {
  image: StageImage;
  alt: string;
  /** Displayed size in CSS pixels: past the stage when zoomed in. */
  size: { width: number; height: number };
  /** The part of it on the stage; only that is drawn. The whole of it if left out. */
  clip?: StageClip | null;
  /** How many of the screen's pixels are one CSS pixel (`useScreenRatio`). */
  ratio: number;
  className?: string;
  /** Called once it shows, not a picture kept or standing in for it. */
  onDrawn?: () => void;
  /** Called as a picture of the worker's is on the screen, before it is painted: which it is (`frame.version`). */
  onFrame?: (version: string) => void;
};

/** The smallest frame fetched, in pixels on its long side. */
const FRAME_STEP = 512;

/**
 * The long side, in device pixels, to fetch a frame at for this display
 * size: doubling steps, so zooming fetches a few sizes, never past `full`
 * (the frame's own size), where the full-size pixels show.
 */
export const frameSide = (
  size: { width: number; height: number },
  ratio: number,
  full: number,
) => {
  const needed = Math.max(size.width, size.height) * ratio;
  let side = FRAME_STEP;
  while (side < needed) side *= 2;
  return full > 0 ? Math.min(side, full) : side;
};

/** Device pixels per frame pixel past which pixels show as squares, as in an image editor. */
const PIXELATED = 3;

/** Lets go of pixels no longer drawn. */
const letGo = (pixels: Pixels | null) => {
  if (pixels && !pixels.kept) pixels.bitmap.close();
};

/** Pixels at the size asked for: the last ones until the next are here. */
function usePixels(
  ask: ((side: number) => Promise<Pixels>) | undefined,
  side: number,
  version: string,
): { bitmap: ImageBitmap; version: string } | null {
  const [pixels, setPixels] = useState<{
    bitmap: ImageBitmap;
    version: string;
  } | null>(null);
  /** On screen, let go of once the next ones replace them. */
  const shown = useRef<Pixels | null>(null);
  useEffect(() => {
    if (!side || !ask) return;
    let cancelled = false;
    ask(side)
      .then((next) => {
        if (cancelled) {
          letGo(next);
          return;
        }
        letGo(shown.current);
        shown.current = next;
        setPixels({ bitmap: next.bitmap, version });
      })
      .catch(() => {
        // Not calculated yet; the next version brings it.
      });
    return () => {
      cancelled = true;
    };
  }, [ask, version, side]);
  useEffect(
    () => () => {
      letGo(shown.current);
      shown.current = null;
    },
    [],
  );
  return pixels;
}

/** What of a photo the stage drew last, whichever element did; null when it isn't one of its pictures. */
type LastDrawn = RefObject<PictureOf | null>;

/** A part in the photo's own pixels, and where it lies. */
type OnTop = Omit<PartPicture, 'picture'> &
  Pick<ShownPart, 'picture' | 'there' | 'latest'>;

type CanvasProps = {
  size: { width: number; height: number };
  clip?: StageClip | null;
  ratio: number;
  thumbUrl?: string;
  alt: string;
  className?: string;
  /** Called once pixels are drawn. */
  onReady?: () => void;
  onDrawn?: () => void;
  onFrame?: (version: string) => void;
  /** The last picture, kept under the next one: not announced. */
  hidden?: boolean;
};

/** The part of a picture on the stage, all of it when nothing says less. */
const partOf = ({ size, clip }: Pick<CanvasProps, 'size' | 'clip'>) =>
  clip ?? { x: 0, y: 0, width: size.width, height: size.height };

/** A place or a length that is a whole number of pixels but for the last digits is that: read from between two, sharp pixels come out soft. */
const evenly = (pixels: number) => {
  const near = Math.round(pixels);
  return Math.abs(pixels - near) < 1e-3 ? near : pixels;
};

/** Draws pixels at display resolution, and `onTop` over them where it lies, as far as it is there. */
function PixelsCanvas({
  bitmap,
  onTop,
  size,
  clip,
  ratio,
  thumbUrl,
  alt,
  className,
  onReady,
  onDrawn,
  hidden = false,
}: CanvasProps & {
  bitmap: ImageBitmap | null;
  onTop: OnTop | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const part = partOf({ size, clip });
  /** All of what is seen is there: else what is under this shows through. */
  const there = !!bitmap || (!!onTop && !onTop.there);

  // Before paint: the canvas moves with the picture as it pans, so it is
  // drawn in the same frame.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || (!bitmap && !onTop)) return;
    // As many as the screen puts it on: from where it begins on the page,
    // but on its way to another room by transform alone, or turned.
    const laid = canvas.getBoundingClientRect();
    const still = Math.abs(laid.width - part.width) < 1 / 16;
    canvas.width = pixelsFrom(still ? laid.left : 0, part.width, ratio);
    canvas.height = pixelsFrom(still ? laid.top : 0, part.height, ratio);
    const context = canvas.getContext('2d');
    if (!context) return;
    context.imageSmoothingQuality = 'high';
    try {
      if (part.width > 0 && part.height > 0) {
        // Where the part in the photo's own pixels lies, in the canvas's.
        const right = canvas.width / part.width;
        const lower = canvas.height / part.height;
        const wide = onTop ? (size.width / onTop.whole.width) * right : 0;
        const tall = onTop ? (size.height / onTop.whole.height) * lower : 0;
        const at = onTop && {
          x: evenly(onTop.x * wide - part.x * right),
          y: evenly(onTop.y * tall - part.y * lower),
          width: evenly(onTop.width * wide),
          height: evenly(onTop.height * tall),
        };
        // Under it, the frame shows only where it doesn't reach.
        const covers =
          !!at &&
          !onTop.there &&
          at.x <= 0 &&
          at.y <= 0 &&
          at.x + at.width >= canvas.width &&
          at.y + at.height >= canvas.height;
        if (bitmap && !covers) {
          const across = bitmap.width / size.width;
          const down = bitmap.height / size.height;
          context.imageSmoothingEnabled = ratio / across < PIXELATED;
          context.drawImage(
            bitmap,
            evenly(part.x * across),
            evenly(part.y * down),
            evenly(part.width * across),
            evenly(part.height * down),
            0,
            0,
            canvas.width,
            canvas.height,
          );
        }
        if (onTop && at) {
          /** Where `box` of the photo lies here. */
          const placed = (
            box: Pick<OnTop, 'x' | 'y' | 'width' | 'height'>,
          ) => ({
            x: evenly(at.x + (box.x - onTop.x) * wide),
            y: evenly(at.y + (box.y - onTop.y) * tall),
            width: evenly(box.width * wide),
            height: evenly(box.height * tall),
          });
          const clear = (box: ReturnType<typeof placed>) => {
            const [from, top] = [Math.ceil(box.x), Math.ceil(box.y)];
            context.clearRect(
              from,
              top,
              Math.max(0, Math.floor(box.x + box.width) - from),
              Math.max(0, Math.floor(box.y + box.height) - top),
            );
          };
          // In the frame's place, not over it, where it is there so far.
          for (const box of (bitmap && onTop.there) || []) clear(placed(box));
          context.imageSmoothingEnabled = wide < PIXELATED;
          const { latest, there: boxes } = onTop;
          // With only the piece that came last there, nothing is in it yet.
          if (!latest || boxes?.length !== 1) {
            context.drawImage(onTop.picture, at.x, at.y, at.width, at.height);
          }
          if (latest) {
            const box = placed(latest);
            clear(box);
            context.drawImage(
              latest.picture,
              box.x,
              box.y,
              box.width,
              box.height,
            );
          }
        }
      }
      if (there) {
        onReady?.();
        onDrawn?.();
      }
    } catch {
      // Replaced while resizing; the new bitmap draws next.
    }
  }, [
    bitmap,
    onTop,
    there,
    ratio,
    size.width,
    size.height,
    part.x,
    part.y,
    part.width,
    part.height,
    onReady,
    onDrawn,
  ]);

  return (
    <>
      {!there && thumbUrl && !onReady ? (
        <Image
          src={thumbUrl}
          alt=""
          fill
          unoptimized
          className={cn('object-contain blur-sm', className)}
        />
      ) : null}
      <canvas
        ref={canvasRef}
        role={hidden ? undefined : 'img'}
        aria-label={hidden ? undefined : alt}
        aria-hidden={hidden || undefined}
        // Its shadow is the whole picture's: a part alone casts none on what is round it.
        className={cn('absolute', (there || !onTop) && className)}
        style={{
          left: part.x,
          top: part.y,
          width: part.width,
          height: part.height,
        }}
      />
    </>
  );
}

/**
 * Draws worker pixels at display resolution. The worker scales them down
 * first, so a 48 MP photo costs the page only what the screen shows. Keeps
 * the last picture until the next one is ready.
 */
function FrameCanvas({
  frame: { photoId, key: frameKey, version, preview, beside = false },
  full,
  last,
  ...shown
}: CanvasProps & {
  frame: NonNullable<StageImage['frame']>;
  /** The frame's long side in its own pixels. */
  full: number;
  last: LastDrawn;
}) {
  const { size, clip, ratio, hidden = false } = shown;
  // As it prints, say: the worker gives it so, the photo itself is as it was.
  const through = useSeenThrough((s) => (beside ? undefined : s[photoId]));
  const ask = useCallback(
    async (side: number) => ({
      bitmap: await renderEngine.frame(photoId, frameKey, {
        maxSide: side,
        preview,
        through,
      }),
    }),
    [photoId, frameKey, preview, through],
  );
  const frame = usePixels(ask, frameSide(size, ratio, full), version);
  // What is on the stage in the photo's own pixels, ahead of its full-size
  // picture (100 % and over): over the frame until that one is drawn.
  const own = useShownPart((s) =>
    !hidden && !beside && s[photoId]?.key === frameKey ? s[photoId] : null,
  );
  const [over, setOver] = useState<ShownPart | null>(null);
  const drawnNow = frame?.version === version;
  if (own ? over !== own : over && drawnNow) setOver(own);
  const whole = !!over && over.chain === frame?.version;
  const onTop = whole ? null : over;
  useEffect(
    () => () => {
      // Pieces laid together go on being laid on.
      if (over?.picture instanceof ImageBitmap) over.picture.close();
      over?.latest?.picture.close();
    },
    [over],
  );
  useEffect(() => {
    if (whole) forgetPart(photoId);
  }, [whole, photoId]);

  // The engine draws what is on the stage in the photo's own pixels while a
  // value that shows only there is dragged: where the view is, and what
  // shows there, which stays round what comes first.
  const part = partOf(shown);
  const chain = over?.chain ?? (frame ? madeFrom(frame.version) : null);
  const tells = !hidden && !beside;
  const pixelForPixel =
    tells &&
    !!clip &&
    clip.width > 0 &&
    clip.height > 0 &&
    screenZoom(Math.max(size.width, size.height) / full, ratio) >= 1;
  useEffect(() => {
    if (!tells) return;
    // Until something of its own is drawn, what the stage showed is under it.
    if (chain) last.current = { photoId, chain };
    const under = last.current;
    renderEngine.seen(
      photoId,
      frameKey,
      pixelForPixel
        ? {
            rect: {
              x: part.x / size.width,
              y: part.y / size.height,
              width: part.width / size.width,
              height: part.height / size.height,
            },
            room: { width: part.width, height: part.height },
            shows: under?.photoId === photoId ? under.chain : null,
            through,
          }
        : null,
    );
  }, [
    tells,
    photoId,
    frameKey,
    chain,
    last,
    pixelForPixel,
    through,
    size.width,
    size.height,
    part.x,
    part.y,
    part.width,
    part.height,
  ]);
  useEffect(() => {
    if (!tells) return;
    return () => renderEngine.seen(photoId, frameKey, null);
  }, [tells, photoId, frameKey]);

  // What is painted over it draws from the same pixels.
  const { onFrame } = shown;
  useLayoutEffect(() => {
    if (!tells || !frame) return;
    noteShownPixels(photoId, { key: frameKey, full, ...frame });
    onFrame?.(frame.version);
  }, [tells, photoId, frameKey, full, frame, onFrame]);
  useEffect(
    () => () => forgetShownPixels(photoId, frameKey),
    [photoId, frameKey],
  );

  return (
    <PixelsCanvas {...shown} bitmap={frame?.bitmap ?? null} onTop={onTop} />
  );
}

/** Draws a picture the window has, as `FrameCanvas` does the worker's. */
function PictureCanvas({
  picture: { version, at, part },
  full,
  ...shown
}: CanvasProps & { picture: StagePicture; full: number }) {
  const side = frameSide(shown.size, shown.ratio, full);
  const pixels = usePixels(at, side, version);
  return (
    <PixelsCanvas
      {...shown}
      bitmap={pixels?.bitmap ?? null}
      onTop={part ?? null}
    />
  );
}

/** Which element shows an image: worker frames of one node share it as they update. */
export const slotOf = (image: StageImage) =>
  image.frame
    ? `frame:${image.frame.photoId}:${image.frame.key}`
    : image.picture
      ? `picture:${image.picture.key}`
      : `url:${image.url ?? image.thumbUrl ?? ''}`;

function Layer({
  image,
  alt,
  size,
  clip,
  ratio,
  className,
  onReady,
  onDrawn,
  onFrame,
  last,
  hidden = false,
}: StageLayerProps & {
  onReady?: () => void;
  last: LastDrawn;
  hidden?: boolean;
}) {
  const { frame, picture } = image;
  if (frame || picture) {
    const drawn = {
      size,
      clip,
      ratio,
      thumbUrl: image.thumbUrl,
      alt,
      className,
      onReady,
      onDrawn,
      onFrame,
      hidden,
      full: Math.max(image.width, image.height),
    };
    return frame ? (
      <FrameCanvas {...drawn} frame={frame} last={last} />
    ) : picture ? (
      <PictureCanvas {...drawn} picture={picture} />
    ) : null;
  }
  return (
    <Image
      src={image.url ?? image.thumbUrl ?? ''}
      alt={hidden ? '' : alt}
      aria-hidden={hidden || undefined}
      fill
      unoptimized
      // Loaded is not decoded yet: the frame waits for it, never shows without.
      decoding="sync"
      onLoad={() => {
        if (!hidden) last.current = image.of ?? null;
        onReady?.();
        onDrawn?.();
      }}
      className={cn('object-contain', className)}
    />
  );
}

/**
 * The picture, double-buffered: when it changes to another file or node,
 * the last one stays underneath until the new one is drawn, so switching
 * layers or finishing an edit never blinks.
 */
export function StageLayer({
  image,
  alt,
  size,
  clip,
  ratio,
  className,
  onDrawn,
  onFrame,
}: StageLayerProps) {
  const slot = slotOf(image);
  const [settled, setSettled] = useState<{ slot: string; image: StageImage }>({
    slot,
    image,
  });
  const ready = useCallback(() => {
    setSettled((current) =>
      current.slot === slot ? current : { slot, image },
    );
  }, [slot, image]);
  const behind = settled.slot !== slot ? settled : null;
  const last = useRef<PictureOf | null>(null);
  // One keyed list, so the last picture keeps its element (and its pixels)
  // when it moves under the next one.
  const layers = [
    ...(behind
      ? [
          <Layer
            key={behind.slot}
            image={behind.image}
            alt=""
            size={size}
            clip={clip}
            ratio={ratio}
            className={className}
            last={last}
            hidden
          />,
        ]
      : []),
    <Layer
      key={slot}
      image={image}
      alt={alt}
      size={size}
      clip={clip}
      ratio={ratio}
      className={className}
      onReady={behind ? ready : undefined}
      onDrawn={onDrawn}
      onFrame={onFrame}
      last={last}
    />,
  ];
  return <>{layers}</>;
}
