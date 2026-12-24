'use client';

import { renderEngine } from '@photo/engine';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Image } from '../../../shared/host';
import { cn } from '../../../shared/lib/utils';

/**
 * Something the stage can show: a file by URL, or pixels that live in the
 * render worker, fetched by photo and frame key.
 */
export type StageImage = {
  width: number;
  height: number;
  thumbUrl?: string;
  url?: string;
  /** `preview`: a step's quick preview, until its full-size result is ready. */
  frame?: { photoId: string; key: string; version: string; preview?: boolean };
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
  className?: string;
  /** Called once it shows, not a picture kept or standing in for it. */
  onDrawn?: () => void;
};

/** The smallest frame fetched, in pixels on its long side. */
const FRAME_STEP = 512;

/**
 * The long side, in device pixels, to fetch a frame at for this display
 * size: doubling steps, so zooming fetches a few sizes, never past `full`
 * (the frame's own size), where the full-size pixels show.
 */
const frameSide = (size: { width: number; height: number }, full: number) => {
  const needed =
    Math.max(size.width, size.height) * (window.devicePixelRatio || 1);
  let side = FRAME_STEP;
  while (side < needed) side *= 2;
  return full > 0 ? Math.min(side, full) : side;
};

/** Device pixels per frame pixel past which pixels show as squares, as in an image editor. */
const PIXELATED = 3;

/**
 * Draws worker pixels at display resolution. The worker scales them down
 * first, so a 48 MP photo costs the page only what the screen shows. Keeps
 * the last picture until the next one is ready.
 */
function FrameCanvas({
  photoId,
  frameKey,
  version,
  preview,
  size,
  clip,
  full,
  thumbUrl,
  alt,
  className,
  onReady,
  onDrawn,
  hidden = false,
}: {
  photoId: string;
  frameKey: string;
  version: string;
  preview?: boolean;
  size: { width: number; height: number };
  clip?: StageClip | null;
  /** The frame's long side in its own pixels. */
  full: number;
  thumbUrl?: string;
  alt: string;
  className?: string;
  /** Called once pixels are drawn. */
  onReady?: () => void;
  onDrawn?: () => void;
  /** The last picture, kept under the next one: not announced. */
  hidden?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  /** The bitmap on screen, closed once the next one replaces it. */
  const shown = useRef<ImageBitmap | null>(null);
  const side = frameSide(size, full);
  const part = clip ?? { x: 0, y: 0, width: size.width, height: size.height };

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` changes when the pixels do
  useEffect(() => {
    if (!side) return;
    let cancelled = false;
    renderEngine
      .frame(photoId, frameKey, { maxSide: side, preview })
      .then((next) => {
        if (cancelled) {
          next.close();
          return;
        }
        shown.current?.close();
        shown.current = next;
        setBitmap(next);
      })
      .catch(() => {
        // Not calculated yet; the next version brings it.
      });
    return () => {
      cancelled = true;
    };
  }, [photoId, frameKey, version, side, preview]);

  useEffect(
    () => () => {
      shown.current?.close();
      shown.current = null;
    },
    [],
  );

  // Before paint: the canvas moves with the picture as it pans, so it is
  // drawn in the same frame.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bitmap) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(part.width * ratio));
    canvas.height = Math.max(1, Math.round(part.height * ratio));
    const context = canvas.getContext('2d');
    if (!context) return;
    const across = bitmap.width / size.width;
    const down = bitmap.height / size.height;
    context.imageSmoothingEnabled = ratio / across < PIXELATED;
    context.imageSmoothingQuality = 'high';
    try {
      if (part.width > 0 && part.height > 0) {
        context.drawImage(
          bitmap,
          part.x * across,
          part.y * down,
          part.width * across,
          part.height * down,
          0,
          0,
          canvas.width,
          canvas.height,
        );
      }
      onReady?.();
      onDrawn?.();
    } catch {
      // Replaced while resizing; the new bitmap draws next.
    }
  }, [
    bitmap,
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
      {!bitmap && thumbUrl && !onReady ? (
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
        className={cn('absolute', className)}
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

/** Which element shows an image: worker frames of one node share it as they update. */
const slotOf = (image: StageImage) =>
  image.frame
    ? `frame:${image.frame.photoId}:${image.frame.key}`
    : `url:${image.url ?? image.thumbUrl ?? ''}`;

function Layer({
  image,
  alt,
  size,
  clip,
  className,
  onReady,
  onDrawn,
  hidden = false,
}: StageLayerProps & { onReady?: () => void; hidden?: boolean }) {
  if (image.frame) {
    return (
      <FrameCanvas
        photoId={image.frame.photoId}
        frameKey={image.frame.key}
        version={image.frame.version}
        preview={image.frame.preview}
        size={size}
        clip={clip}
        full={Math.max(image.width, image.height)}
        thumbUrl={image.thumbUrl}
        alt={alt}
        className={className}
        onReady={onReady}
        onDrawn={onDrawn}
        hidden={hidden}
      />
    );
  }
  return (
    <Image
      src={image.url ?? image.thumbUrl ?? ''}
      alt={hidden ? '' : alt}
      aria-hidden={hidden || undefined}
      fill
      unoptimized
      onLoad={(event) => {
        onReady?.();
        if (!onDrawn) return;
        // Loaded is not drawn yet: a large one is still to be decoded.
        event.currentTarget.decode().then(onDrawn, onDrawn);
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
  className,
  onDrawn,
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
            className={className}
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
      className={className}
      onReady={behind ? ready : undefined}
      onDrawn={onDrawn}
    />,
  ];
  return <>{layers}</>;
}
