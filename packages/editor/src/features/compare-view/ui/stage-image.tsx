'use client';

import { renderEngine } from '@photo/engine';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useEngineLosses } from '../../../entities/photo';
import { Image } from '../../../shared/host';
import { cn } from '../../../shared/lib/utils';
import { useShowsPastWhite } from '../model/hdr-view';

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

type FrameProps = {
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
  /** The last picture, kept under the next one: not announced. */
  hidden?: boolean;
};

/**
 * Hands `take` the frame each time it changes, fetched at `side` pixels;
 * `hdr` with its light past white. The bitmap is `take`'s to close.
 */
function useFrame(
  {
    photoId,
    frameKey,
    version,
    preview,
    size,
    full,
  }: Pick<
    FrameProps,
    'photoId' | 'frameKey' | 'version' | 'preview' | 'size' | 'full'
  >,
  hdr: boolean,
  take: (bitmap: ImageBitmap) => void,
) {
  const side = frameSide(size, full);
  // A lost GPU device: the frame is asked for again, drawn on the new one.
  const losses = useEngineLosses();

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` and `losses` change when the pixels do
  useEffect(() => {
    if (!side) return;
    let cancelled = false;
    renderEngine
      .frame(photoId, frameKey, { maxSide: side, preview, hdr })
      .then((next) => {
        if (cancelled) next.close();
        else take(next);
      })
      .catch(() => {
        // Not calculated yet; the next version brings it.
      });
    return () => {
      cancelled = true;
    };
  }, [photoId, frameKey, version, side, preview, hdr, take, losses]);
}

/** The thumbnail while there is no frame yet. */
const Waiting = ({
  thumbUrl,
  className,
}: Pick<FrameProps, 'thumbUrl' | 'className'>) =>
  thumbUrl ? (
    <Image
      src={thumbUrl}
      alt=""
      fill
      unoptimized
      className={cn('object-contain blur-sm', className)}
    />
  ) : null;

/**
 * Draws worker pixels at display resolution. The worker scales them down
 * first, so a 48 MP photo costs the page only what the screen shows. Keeps
 * the last picture until the next one is ready.
 */
function FrameCanvas(props: FrameProps) {
  const { size, clip, thumbUrl, alt, className, onReady, hidden } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  /** The bitmap on screen, closed once the next one replaces it. */
  const shown = useRef<ImageBitmap | null>(null);
  const part = clip ?? { x: 0, y: 0, width: size.width, height: size.height };
  const take = useCallback((next: ImageBitmap) => {
    shown.current?.close();
    shown.current = next;
    setBitmap(next);
  }, []);
  useFrame(props, false, take);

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
  ]);

  return (
    <>
      {!bitmap && !onReady ? (
        <Waiting thumbUrl={thumbUrl} className={className} />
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

/**
 * The same with light past white (`useShowsPastWhite`): the worker's frame,
 * in half floats, becomes the canvas itself, and the screen shows it as
 * bright as it can. A 2D canvas would cut it at white. The whole picture is
 * the canvas's, moved and zoomed as an element, so nothing is drawn as it
 * moves.
 */
function HdrFrameCanvas(props: FrameProps) {
  const { size, thumbUrl, alt, className, onReady, hidden } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** The frame's width in its own pixels; null before the first. */
  const [across, setAcross] = useState<number | null>(null);
  const take = useCallback((next: ImageBitmap) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('bitmaprenderer');
    if (!canvas || !context) {
      next.close();
      return;
    }
    const { width, height } = next;
    // A new size empties the canvas: filled again before it is painted.
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.transferFromImageBitmap(next);
    setAcross(width);
  }, []);
  useFrame(props, true, take);
  useLayoutEffect(() => {
    if (across !== null) onReady?.();
  }, [across, onReady]);
  const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio;
  const squares = across && (size.width * ratio) / across >= PIXELATED;
  return (
    <>
      {across === null && !onReady ? (
        <Waiting thumbUrl={thumbUrl} className={className} />
      ) : null}
      <canvas
        ref={canvasRef}
        role={hidden ? undefined : 'img'}
        aria-label={hidden ? undefined : alt}
        aria-hidden={hidden || undefined}
        data-hdr
        className={cn(
          'absolute top-0 left-0',
          squares && '[image-rendering:pixelated]',
          className,
        )}
        style={{ width: size.width, height: size.height }}
      />
    </>
  );
}

/** Which element shows an image: worker frames of one node share it as they update, those with light past white another. */
const slotOf = (image: StageImage, hdr: boolean) =>
  image.frame
    ? `frame:${image.frame.photoId}:${image.frame.key}${hdr ? ':hdr' : ''}`
    : `url:${image.url ?? image.thumbUrl ?? ''}`;

function Layer({
  image,
  alt,
  size,
  clip,
  className,
  onReady,
  hidden = false,
  hdr,
}: StageLayerProps & { onReady?: () => void; hidden?: boolean; hdr: boolean }) {
  if (image.frame) {
    const Canvas = hdr ? HdrFrameCanvas : FrameCanvas;
    return (
      <Canvas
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
      onLoad={onReady}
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
}: StageLayerProps) {
  const hdr = useShowsPastWhite(image.frame?.photoId);
  const slot = slotOf(image, hdr);
  const [settled, setSettled] = useState({ slot, image, hdr });
  const ready = useCallback(() => {
    setSettled((current) =>
      current.slot === slot ? current : { slot, image, hdr },
    );
  }, [slot, image, hdr]);
  const behind = settled.slot !== slot ? settled : null;
  // One keyed list, so the last picture keeps its element (and its pixels)
  // when it moves under the next one.
  const layers = [
    ...(behind
      ? [
          <Layer
            key={behind.slot}
            image={behind.image}
            hdr={behind.hdr}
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
      hdr={hdr}
      alt={alt}
      size={size}
      clip={clip}
      className={className}
      onReady={behind ? ready : undefined}
    />,
  ];
  return <>{layers}</>;
}
