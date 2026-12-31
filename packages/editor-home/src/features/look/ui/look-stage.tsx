import {
  cn,
  FocusMarks,
  type Look,
  type PhotoLooks,
  useDelayed,
  useScreenRatio,
  useT,
  useWorkThumb,
  type Work,
} from '@photo/editor';
import type { Size } from '@photo/engine';
import { Spinner } from '@photo/ui/components/spinner';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { aheadOf, type LookSet } from '../../../shared/lib/look-set';
import { useLook, useLookLikes } from '../../../shared/model/look';
import { type Box, lookPlaces } from '../lib/arrange';
import { type Drawable, drawPhoto } from '../lib/draw';
import { usePhotoLook, useSizes } from '../lib/use-look';
import { useLookPointer } from '../lib/use-look-pointer';
import { covers, placed } from '../lib/view';
import { screen } from '../model/screen';
import { ROOM as FACE_ROOM } from './look-faces';

/** Between photos side by side. */
const GAP = 10;
/** How many are made ready the way the person goes. */
const AHEAD = 3;

/** How large photos are when nothing says it yet: about a camera's. */
const USUAL = 24_000_000;

/** A photo's own size: as read, else a likely one of its shape, so looking on closely stays as close. */
function sizeOf(work: Work, look: Look, area: number): Size {
  if (look.photo) return look.photo;
  const aspect = work.width / work.height || 1;
  return {
    width: Math.round(Math.sqrt(area * aspect)),
    height: Math.round(Math.sqrt(area / aspect)),
  };
}

const NO_OFF = { x: 0, y: 0 };

/** A place on whole pixels of the screen, or what is drawn in it would blur. */
function onPixels({ left, top, width, height }: Box, ratio: number): Box {
  const on = (value: number) => Math.round(value * ratio) / ratio;
  return {
    left: on(left),
    top: on(top),
    width: on(left + width) - on(left),
    height: on(top + height) - on(top),
  };
}

/** The picture a photo's thumbnail is, once it can be drawn. */
function useThumb(work: Work): HTMLImageElement | null {
  const url = useWorkThumb(work.id, work.picture);
  const [ready, setReady] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!url) return;
    let isOn = true;
    const image = new Image();
    image.src = url;
    image.decode().then(
      () => isOn && setReady(image),
      () => {},
    );
    return () => {
      isOn = false;
    };
  }, [url]);
  return ready && ready.src === url ? ready : null;
}

/**
 * One place, and the photo in it: drawn from the best there is of it. Until
 * there is anything, what was there before stays, so going on never shows
 * an empty place.
 */
function LookPlace({
  work,
  box,
  looks,
  ratio,
  area,
  isAt,
  alone,
}: {
  work: Work;
  box: Box;
  looks: PhotoLooks;
  ratio: number;
  area: number;
  /** Marks are for this one, among several. */
  isAt: boolean;
  alone: boolean;
}) {
  const t = useT();
  const marks = useLookLikes((s) => s.focus);
  const unsaid = useLook((s) => s.unsaid === work.id);
  const zoom = useLook((s) => s.zoom);
  const look = usePhotoLook(looks, work.id);
  const off = useLook((s) => s.off[work.id]) ?? NO_OFF;
  const thumb = useThumb(work);
  const now = placed(sizeOf(work, look, area), box, ratio, zoom, off);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { fit } = look;
  // Its own pixels are drawn where they say more than what was made for its place.
  const own =
    look.own && (!fit || now.width * ratio > fit.width * 1.02)
      ? look.own
      : undefined;
  // One no larger than its place is read whole at once.
  const isWhole = !!fit && !!look.photo && fit.width >= look.photo.width;
  // A soft picture must not pass for a photo out of focus: its own pixels are on their way.
  const isReading = useDelayed(
    !!zoom &&
      !look.problem &&
      !isWhole &&
      (!fit || now.width * ratio > fit.width * 1.02) &&
      !(own && covers(own.part, now.seen)),
  );
  const width = Math.round(box.width * ratio);
  const height = Math.round(box.height * ratio);

  // Every time it is drawn anew: nothing else says a picture is still there.
  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element) return;
    if (element.width !== width || element.height !== height) {
      element.width = width;
      element.height = height;
    }
    const pictures: Drawable[] = [
      ...(fit ? [{ of: fit, own: isWhole }] : thumb ? [{ image: thumb }] : []),
      ...(own ? [{ of: own, own: true }] : []),
    ];
    if (!pictures.length && work.picture !== null) return;
    drawPhoto(element, now, ratio, pictures);
    element.dataset.drawn = work.id;
    element.dataset.from =
      own || (isWhole && zoom) ? 'own' : fit ? 'fit' : 'thumb';
  });

  return (
    <div
      data-look={work.id}
      data-at={isAt || undefined}
      className="absolute overflow-hidden"
      style={{ ...box }}
    >
      <canvas
        ref={canvas}
        role="img"
        aria-label={work.name}
        className="block size-full"
      />
      {/* Whose marks they are, and which has the keys. */}
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute rounded-xs',
          isAt && !alone && 'ring-2 ring-brand ring-inset',
        )}
        style={{
          left: Math.max(0, now.left),
          top: Math.max(0, now.top),
          width: Math.min(box.width, now.width),
          height: Math.min(box.height, now.height),
        }}
      />
      {marks && look.focus ? (
        <div
          className="pointer-events-none absolute"
          style={{
            left: now.left,
            top: now.top,
            width: now.width,
            height: now.height,
          }}
        >
          <FocusMarks {...look.focus} />
        </div>
      ) : null}
      {isReading ? (
        <p
          role="status"
          className="absolute inset-x-3 bottom-3 m-0 mx-auto flex w-fit items-center gap-2 rounded-md bg-black/65 px-2.5 py-1.5 text-xs whitespace-nowrap text-white"
        >
          <Spinner className="size-3.5" />
          {t('Reading it closely…')}
        </p>
      ) : null}
      {unsaid && !isReading ? (
        <p
          role="status"
          data-focus-unsaid
          className="absolute inset-x-3 bottom-3 m-0 mx-auto w-fit max-w-full rounded-md bg-black/65 px-2.5 py-1.5 text-center text-xs text-white [overflow-wrap:anywhere]"
        >
          {t('This photo’s file doesn’t say where it was focused.')}
        </p>
      ) : null}
      {look.problem && !look.fit ? (
        <p className="absolute inset-x-3 bottom-3 m-0 mx-auto w-fit max-w-full rounded-md bg-black/65 px-2.5 py-1.5 text-center text-xs text-white [overflow-wrap:anywhere]">
          {look.problem === 'missing'
            ? t('The photo isn’t where it was. This is its small picture.')
            : look.problem === 'permission'
              ? t('Open it to allow reading it. This is its small picture.')
              : t('It couldn’t be read. This is its small picture.')}
        </p>
      ) : null}
    </div>
  );
}

/** The photos looked at, as large as the window lets them be. */
export function LookStage({
  looks,
  set,
  works,
  reads,
}: {
  looks: PhotoLooks;
  set: LookSet;
  works: ReadonlyMap<string, Work>;
  /** Whether their faces and focus are read. */
  reads: boolean;
}) {
  const t = useT();
  const ratio = useScreenRatio();
  const stage = useRef<HTMLElement>(null);
  const [room, setRoom] = useState<Size>({ width: 0, height: 0 });
  const zoom = useLook((s) => s.zoom);
  const off = useLook((s) => s.off);
  const faces = useLookLikes((s) => s.faces);
  const span = useLookLikes((s) => s.faceSpan);
  const focus = useLookLikes((s) => s.focus);

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    const read = () =>
      setRoom({ width: element.clientWidth, height: element.clientHeight });
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const shown = useMemo(
    () => set.shown.flatMap((id) => works.get(id) ?? []),
    [set.shown, works],
  );
  // Their shapes alone place them: what is said of them moves nothing.
  const shapes = shown.map((work) => work.width / work.height || 1).join();
  const places = useMemo(
    () =>
      lookPlaces(shapes.split(',').map(Number), room, GAP).map((box) =>
        onPixels(box, ratio),
      ),
    [shapes, room, ratio],
  );

  // The size of the last one known, for one that isn't yet.
  const sizes = useSizes(looks, set.shown);
  const [area, setArea] = useState(USUAL);
  const known = sizes.find((each) => each > 0);
  if (known && known !== area) setArea(known);

  // What is on the screen, for what reads the pictures and what moves them.
  const tell = useCallback(() => {
    if (!places.length) return;
    const photos = new Map(
      shown.map((work, i) => [
        work.id,
        {
          place: places[i],
          photo: sizeOf(work, looks.get(work.id), area),
        },
      ]),
    );
    screen.now = { looks, ratio, photos };
    const one = (id: string) => {
      const of = photos.get(id);
      if (!of) return [];
      const whole = placed(of.photo, of.place, ratio, null);
      return [
        {
          id,
          box: {
            width: Math.round(whole.width * ratio),
            height: Math.round(whole.height * ratio),
          },
          // A photo whose faces are beside it is read whole.
          seen: zoom
            ? placed(of.photo, of.place, ratio, zoom, off[id]).seen
            : undefined,
        },
      ];
    };
    // Faces closer than the photo's place shows them take its own pixels.
    const at = photos.get(set.at);
    const isCloser =
      faces &&
      !!at &&
      (FACE_ROOM * ratio) / (span * Math.min(at.photo.width, at.photo.height)) >
        placed(at.photo, at.place, ratio, null).scale;
    looks.show({
      shown: [set.at, ...set.shown.filter((id) => id !== set.at)].flatMap(one),
      ahead: aheadOf(set, AHEAD),
      own: zoom ? 'all' : isCloser ? 'first' : 'none',
      faces: reads,
      focus,
    });
  }, [
    places,
    shown,
    looks,
    ratio,
    set,
    zoom,
    off,
    faces,
    span,
    area,
    reads,
    focus,
  ]);
  // Said again once a photo's own size is known.
  const told = sizes.join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: what `looks` has of them
  useLayoutEffect(tell, [tell, told]);

  const pointer = useLookPointer(stage);
  return (
    <section
      ref={stage}
      aria-label={t('Photos')}
      {...pointer}
      className={cn(
        'relative min-h-0 min-w-0 flex-1 touch-none select-none overflow-hidden',
        zoom ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in',
      )}
    >
      {shown.map((work, i) =>
        places[i] ? (
          <LookPlace
            // Its place stays as photos go through it.
            // biome-ignore lint/suspicious/noArrayIndexKey: a place, not the photo in it
            key={i}
            work={work}
            box={places[i]}
            looks={looks}
            ratio={ratio}
            area={area}
            isAt={work.id === set.at}
            alone={shown.length === 1}
          />
        ) : null,
      )}
    </section>
  );
}
