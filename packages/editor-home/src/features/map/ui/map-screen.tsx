'use client';

import { fromMap, type LibraryItem, placeOf } from '@photo/doc';
import { cn, useT } from '@photo/editor';
import { Image } from '@photo/editor/host';
import { Button } from '@photo/ui/components/button';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { MapPinIcon, MapPinPlusIcon } from 'lucide-react';
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  loadMap,
  showPlaces,
  sizeMap,
  useMap,
} from '../../../shared/model/map';
import { type Dot, dotOf } from '../lib/draw';
import { useMapHand } from '../lib/use-map-hand';
import { type PhotoDrag, usePhotoDrag } from '../lib/use-photo-drag';
import { onTrack, placePhotos } from '../model/place';
import { SaveCard, TrackCard } from './cards';
import { Ground } from './ground';
import { MapTools, ZoomTools } from './map-tools';
import { Scale } from './scale';

const NONE: readonly Dot[] = [];
/** Wider than this the photos are beside the map, not under it. */
const BESIDE = 640;
/** The bar over Home's photos. */
const BAR = 48;

/** The photos under the pointer on their way to the map. */
function Pulled({ drag }: { drag: PhotoDrag }) {
  const t = useT();
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-50"
      style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}
    >
      {/* Where they would be: the pin's foot is on the pointer. */}
      <div
        data-pulled
        className="absolute bottom-0 left-0 flex -translate-x-1/2 flex-col items-center"
      >
        <div
          className={cn(
            'relative size-16 overflow-hidden rounded-lg border-2 border-background bg-card shadow-card-lifted',
            !drag.isOver && 'opacity-70',
          )}
        >
          {drag.picture ? (
            <Image
              src={drag.picture}
              alt=""
              fill
              unoptimized
              className="object-cover"
            />
          ) : null}
        </div>
        <MapPinIcon
          className={cn(
            'size-6 fill-brand text-background',
            !drag.isOver && 'invisible',
          )}
        />
      </div>
      {drag.ids.length > 1 ? (
        <span className="absolute bottom-20 left-5 rounded-full bg-brand px-1.5 py-0.5 text-2xs whitespace-nowrap text-brand-foreground tabular-nums">
          {t('{count} photos', { count: drag.ids.length })}
        </span>
      ) : null}
    </div>
  );
}

/** Puts the photos picked where the map is pressed next. */
function PutPicked({ count }: { count: number }) {
  const t = useT();
  const placing = useMap((s) => s.placing);
  if (!count) return null;
  return placing ? (
    <div className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-popover py-1 pr-1 pl-3 text-popover-foreground shadow-float">
      <p role="status" className="m-0 text-xs [overflow-wrap:anywhere]">
        {t('Press the map where they were taken.')}
      </p>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => useMap.setState({ placing: false })}
        className="pointer-coarse:h-11"
      >
        {t('Cancel')}
      </Button>
    </div>
  ) : (
    <Button
      size="sm"
      onClick={() => useMap.setState({ placing: true })}
      className="gap-1.5 shadow-float pointer-coarse:h-11"
    >
      <MapPinPlusIcon aria-hidden />
      {count === 1 ? t('Place 1 photo') : t('Place {count} photos', { count })}
    </Button>
  );
}

/** Whose the streets are: said wherever they show. */
function Credits() {
  const link = 'underline-offset-2 hover:underline';
  return (
    <p className="pointer-events-auto m-0 rounded-md bg-popover/85 px-1.5 py-0.5 text-right text-2xs text-popover-foreground [overflow-wrap:anywhere]">
      <a
        href="https://openfreemap.org"
        target="_blank"
        rel="noreferrer"
        className={link}
      >
        OpenFreeMap
      </a>{' '}
      <a
        href="https://www.openmaptiles.org/"
        target="_blank"
        rel="noreferrer"
        className={link}
      >
        © OpenMapTiles
      </a>{' '}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
        className={link}
      >
        © OpenStreetMap
      </a>
    </p>
  );
}

/**
 * The photos on a map: each with a place a dot of its own, and beside it
 * those the map shows, or those with no place, to be put on it. Under the
 * dots is the app's own land; streets come over the network once asked for.
 */
export function MapScreen({
  items,
  picked,
  onPick,
  children,
}: {
  /** The photos the filter finds, on what shows or not. */
  items: readonly LibraryItem[];
  picked: ReadonlySet<string>;
  onPick: (ids: readonly string[]) => void;
  /** The photos listed now. */
  children: ReactNode;
}) {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const [isBeside, setIsBeside] = useState(true);
  const list = useMap((s) => s.list);
  const placing = useMap((s) => s.placing);
  const track = useMap((s) => s.track);
  const saving = useMap((s) => s.saving);
  const streets = useMap((s) => s.streets);

  const dots = useMemo(
    () =>
      items.flatMap(({ id, info, file }) => {
        const place = placeOf(info, file);
        return place ? [dotOf(id, place)] : [];
      }),
    [items],
  );
  // Those picked, when some are; else every one the filter finds.
  const asked = useMemo(
    () =>
      track && picked.size ? items.filter(({ id }) => picked.has(id)) : items,
    [track, items, picked],
  );
  const placed = useMemo(
    () => (track ? onTrack(asked, track) : null),
    [track, asked],
  );
  const ghosts = useMemo(
    () => (placed ? [...placed].map(([id, place]) => dotOf(id, place)) : NONE),
    [placed],
  );

  const now = useRef(dots);
  useLayoutEffect(() => {
    now.current = dots;
  });
  useLayoutEffect(() => {
    const element = map.current;
    const whole = root.current;
    if (!element || !whole) return;
    loadMap();
    const read = () => {
      const beside = whole.clientWidth >= BESIDE;
      setIsBeside(beside);
      const { width, height } = element.getBoundingClientRect();
      sizeMap(
        { width: Math.round(width), height: Math.round(height) },
        now.current.map(({ place }) => place),
      );
      useMap.setState({ over: beside ? 0 : Math.round(height) });
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    observer.observe(whole);
    return () => {
      observer.disconnect();
      useMap.setState({ over: 0, placing: false, pointed: null });
    };
  }, []);
  // None picked: nothing to put anywhere.
  useEffect(() => {
    if (!picked.size) useMap.setState({ placing: false });
  }, [picked]);

  const onAll = () => showPlaces(dots.map(({ place }) => place));
  const hand = useMapHand(map, dots, {
    onPut: (at) => {
      const { view, size } = useMap.getState();
      if (view) placePhotos([...picked], fromMap(view, size, at));
    },
    onDots: (ids) => {
      useMap.setState({ list: 'here' });
      onPick(ids);
    },
    onAll,
  });
  const { drag, onPointerDown } = usePhotoDrag(
    map,
    (id) => (picked.has(id) ? [...picked] : [id]),
    placePhotos,
  );

  const without = items.length - dots.length;
  const card =
    track && placed ? (
      <TrackCard track={track} items={asked} placed={placed} />
    ) : saving ? (
      <SaveCard key={saving.id ?? 'new'} saving={saving} />
    ) : null;
  return (
    <div ref={root} className="@container min-w-0">
      <div className="flex flex-col @[640px]:flex-row @[640px]:gap-3">
        <div className="sticky top-12 z-[6] h-[46cqh] shrink-0 bg-deep @[640px]:h-[calc(100cqh-64px)] @[640px]:min-w-0 @[640px]:flex-1 @[640px]:shrink">
          <div
            ref={map}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a map is gone over with the keys
            tabIndex={0}
            role="application"
            aria-label={t('Map', undefined, 'world')}
            aria-description={t(
              'Arrows move it, plus and minus go nearer and further, 0 shows every photo, Enter takes the photos in the middle.',
            )}
            data-placing={placing || undefined}
            {...hand}
            className={cn(
              'group/map relative size-full touch-none overflow-hidden rounded-xl border border-border bg-map-sea outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              placing
                ? 'cursor-crosshair'
                : 'cursor-grab active:cursor-grabbing',
              drag?.isOver && 'ring-2 ring-brand',
            )}
          >
            <div className="pointer-events-none absolute inset-0">
              <Ground dots={dots} ghosts={ghosts} picked={picked} />
              {/* What the keys put photos on, or take. */}
              <span
                aria-hidden
                className={cn(
                  'absolute top-1/2 left-1/2 size-5 -translate-1/2 rounded-full border-2 border-brand opacity-0 group-focus-visible/map:opacity-100',
                  saving && 'opacity-100',
                )}
              />
            </div>
          </div>
          <div className="pointer-events-none absolute inset-2 flex flex-col justify-between gap-2">
            <div className="flex items-start justify-between gap-2 *:pointer-events-auto">
              <div className="grid w-72 min-w-0 shrink grid-cols-1 justify-items-start gap-2">
                {isBeside && card ? card : <PutPicked count={picked.size} />}
              </div>
              <MapTools />
            </div>
            <div className="flex items-end justify-end gap-2 *:last:pointer-events-auto">
              <div className="grid min-w-0 grid-cols-1 justify-items-end gap-1">
                <Scale isOver={streets} />
                {streets ? <Credits /> : null}
              </div>
              <ZoomTools onAll={onAll} />
            </div>
          </div>
        </div>
        <div
          onPointerDown={onPointerDown}
          onPointerOver={(event) => {
            const id =
              event.target instanceof Element
                ? (event.target
                    .closest('[data-photo]')
                    ?.getAttribute('data-photo') ?? null)
                : null;
            if (useMap.getState().pointed !== id) {
              useMap.setState({ pointed: id });
            }
          }}
          onPointerLeave={() => useMap.setState({ pointed: null })}
          className="min-w-0 @[640px]:w-72 @[640px]:shrink-0"
        >
          <div
            className="sticky z-[5] bg-deep py-2 @[640px]:pt-0"
            style={{ top: isBeside ? BAR : undefined }}
          >
            <ToggleGroup
              aria-label={t('Photos listed')}
              value={[list]}
              onValueChange={([value]) => {
                if (value) useMap.setState({ list: value as 'here' | 'none' });
              }}
              className="w-full gap-1"
            >
              <ToggleGroupItem
                value="here"
                className="h-8 flex-1 text-xs whitespace-nowrap pointer-coarse:h-11"
              >
                {t('On the map')}
              </ToggleGroupItem>
              <ToggleGroupItem
                value="none"
                className="h-8 flex-1 gap-1.5 text-xs whitespace-nowrap pointer-coarse:h-11"
              >
                {t('No place')}
                <span className="text-2xs text-faint tabular-nums">
                  {without}
                </span>
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          {isBeside || !card ? null : <div className="pb-3">{card}</div>}
          {children}
        </div>
      </div>
      {drag ? <Pulled drag={drag} /> : null}
    </div>
  );
}

/** What is said where no photo is listed. */
export function MapEmpty() {
  const t = useT();
  const list = useMap((s) => s.list);
  return (
    <p className="m-0 px-1 py-6 text-center text-xs text-muted-foreground [overflow-wrap:anywhere]">
      {list === 'none'
        ? t('Every photo here has a place.')
        : t('No photo was taken here. Pull one onto the map, or move the map.')}
    </p>
  );
}
