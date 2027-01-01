'use client';

import {
  askLittle,
  isLittleOpen,
  useIsPhone,
  useT,
  type Work,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from '@photo/ui/components/context-menu';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@photo/ui/components/empty';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { useMap } from '../../../shared/model/map';
import { PhotoGrid, type PhotoGridHandle } from '../../../shared/ui/photo-grid';
import { useLibraryKeys } from '../lib/use-library-keys';
import { painting } from '../lib/use-painting';
import { gridDrag, useDrop } from '../lib/use-photo-drag';
import { asShown, showing } from '../model/actions';
import {
  actingOn,
  clearFilter,
  keepPicked,
  loadLibraryView,
  pickAll,
  showAll,
  useLibrary,
} from '../model/library';
import { type ShownPhoto, useShownPhotos } from '../model/shown';
import { useVisualSearch } from '../model/visual-search';
import { LibraryBar, usePlaceName } from './library-bar';
import { PhotoCell } from './photo-cell';
import { PhotoMenuItems } from './photo-menu';
import { LibrarySides } from './sides';
import { VisualSearch } from './visual-search';

/** How high a row is until the person says otherwise. */
const HEIGHT = 208;
const PHONE_HEIGHT = 124;
/** The bar's height, which stays over the photos. */
const BAR = 48;
/** What says which photos are listed beside a map. */
const LISTED = 48;

const keyOf = (photo: ShownPhoto) => photo.id;
const aspectOf = (photo: ShownPhoto) => photo.width / photo.height;

/** Where photos dragged would go in, between two others. */
function DropLine() {
  const drop = useDrop((s) => s.drop);
  return drop ? (
    <span
      aria-hidden
      data-drop-line
      className="pointer-events-none absolute w-[3px] -translate-x-1/2 rounded-full bg-brand"
      style={{ left: drop.x, top: drop.top, height: drop.height }}
    />
  ) : null;
}

/**
 * Home's photos (design 100): every one kept, in rows, with the bar that
 * finds, orders and sizes them and acts on those picked. Nothing kept yet
 * says what to do.
 */
export function Library({
  scroller,
  startAt,
  onStarted,
  info,
  faces,
  map,
  children,
}: {
  /** Home, which scrolls. */
  scroller: HTMLElement | null;
  startAt?: number;
  onStarted: () => void;
  /** What is said of these photos, to read and to say. */
  info: (ids: readonly string[]) => ReactNode;
  /** The faces in the photos, in the photos' place while they are named. */
  faces: ReactNode;
  /** The photos on a map, with those listed beside it. */
  map: (on: {
    items: readonly Work[];
    picked: ReadonlySet<string>;
    onPick: (ids: readonly string[]) => void;
    list: ReactNode | null;
  }) => ReactNode;
  /** What brings photos in, on the bar. */
  children?: ReactNode;
}) {
  const t = useT();
  const isPhone = useIsPhone();
  const { works, told, here, shown, all, found, facets, space } =
    useShownPhotos();
  const place = useLibrary((s) => s.place);
  const isAsking = useVisualSearch((s) => s.asking);
  const name = usePlaceName();
  const own = useLibrary((s) => s.height);
  const at = useLibrary((s) => s.at);
  const isMap = place.kind === 'map';
  const asked = own ?? (isPhone ? PHONE_HEIGHT : HEIGHT);
  // Beside a map there is less room.
  const height = isMap ? Math.min(asked, PHONE_HEIGHT) : asked;
  const over = useMap((s) => s.over);
  const picked = useLibrary((s) => (isMap ? s.picked : null));
  const grid = useRef<PhotoGridHandle | null>(null);
  useLibraryKeys(grid, height);

  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    loadLibraryView();
    // Gone to a collection, or with a side beside them, the photos have the
    // screen: what greets is scrolled past.
    return useLibrary.subscribe((now, before) => {
      const isAsked =
        now.place !== before.place ||
        (now.sides.list && !before.sides.list) ||
        (now.sides.info && !before.sides.info);
      if (!isAsked || !scroller || !bar.current) return;
      const over =
        bar.current.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top;
      if (over > 0) scroller.scrollTop += over;
    });
  }, [scroller]);

  // What the keys and a range go by, before anything can ask.
  useLayoutEffect(() => {
    showing.list = shown;
    showing.ids = shown.map((photo) => photo.id);
    const first = showing.ids[0] ?? null;
    if (useLibrary.getState().first !== first) useLibrary.setState({ first });
  }, [shown]);
  // A photo no longer there, or not found by the filter, isn't picked.
  useEffect(() => {
    if (works) keepPicked(new Set(shown.map((photo) => photo.id)));
  }, [shown, works]);

  // Changed a little at a time: others picked meanwhile are gone on with.
  useEffect(
    () =>
      useLibrary.subscribe((now, before) => {
        if (now.picked === before.picked || !now.picked.size) return;
        if (isLittleOpen()) askLittle([...now.picked]);
      }),
    [],
  );

  const [menuFor, setMenuFor] = useState<string[]>([]);
  const byFinger = useRef(false);
  const cell = useCallback(
    (photo: ShownPhoto) => (
      <PhotoCell
        photo={photo}
        space={space ? (space.get(photo.id) ?? 0) : undefined}
      />
    ),
    [space],
  );

  const photos = (
    <ContextMenu>
      <ContextMenuTrigger
        // A finger that stays picks the photo: the bar has the rest.
        onTouchStart={(event) => event.preventBaseUIHandler()}
        onPointerDown={(event) => {
          byFinger.current = event.pointerType === 'touch';
        }}
        onContextMenu={(event) => {
          const id =
            event.target instanceof Element
              ? event.target.closest('[data-photo]')?.getAttribute('data-photo')
              : null;
          if (id && !byFinger.current) {
            setMenuFor(asShown(actingOn(id)));
            return;
          }
          // Between the photos there is nothing to ask about.
          event.preventBaseUIHandler();
          event.preventDefault();
        }}
      >
        <div className="relative" {...gridDrag(showing)} {...painting}>
          <PhotoGrid
            items={shown}
            keyOf={keyOf}
            aspectOf={aspectOf}
            height={height}
            scroller={scroller}
            under={BAR + (isMap ? over + LISTED : 0)}
            startAt={startAt}
            onStarted={onStarted}
            handle={grid}
            held={at ? showing.ids.indexOf(at) : undefined}
            label={name}
          >
            {cell}
          </PhotoGrid>
          <DropLine />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-max">
        <PhotoMenuItems ids={menuFor} kind="context" />
      </ContextMenuContent>
    </ContextMenu>
  );
  return (
    <>
      {/* Its own colour under the photos that pass, from edge to edge. */}
      <div
        ref={bar}
        className="sticky top-0 z-10 -mx-4 bg-deep px-4 sm:-mx-8 sm:px-8"
      >
        <div className="flex h-12 min-w-0 items-center gap-1.5 pr-[76px] max-sm:gap-0.5 sm:gap-2 sm:pr-[60px] pointer-coarse:pr-[88px]">
          {works ? (
            <LibraryBar
              total={here}
              found={found}
              facets={facets}
              height={height}
            >
              {children}
            </LibraryBar>
          ) : null}
        </div>
      </div>
      <LibrarySides works={told} info={info}>
        <VisualSearch />
        {!works ? null : place.kind === 'faces' ? (
          faces
        ) : isMap ? (
          map({
            items: all,
            picked: picked ?? new Set(),
            onPick: pickAll,
            list: shown.length ? photos : null,
          })
        ) : !works.length ? (
          <Empty className="border border-dashed border-border">
            <EmptyHeader>
              <EmptyTitle>{t('Nothing here yet')}</EmptyTitle>
              <EmptyDescription>
                {t('Open a photo or start a new canvas above.')}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : !here ? (
          <Empty className="border border-dashed border-border">
            <EmptyHeader>
              <EmptyTitle>{t('No photos in it yet')}</EmptyTitle>
              <EmptyDescription>
                {place.kind === 'collection'
                  ? t('Put photos in it from their menu.')
                  : t('Photos that are of it show here.')}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="secondary" size="sm" onClick={showAll}>
                {t('Show all photos')}
              </Button>
            </EmptyContent>
          </Empty>
        ) : !shown.length ? (
          <Empty className="border border-dashed border-border">
            <EmptyHeader>
              <EmptyTitle role="status">
                {isAsking ? t('Looking…') : t('No photo is like that')}
              </EmptyTitle>
              <EmptyDescription>
                {t('Take a filter off, or look at them all.')}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="secondary" size="sm" onClick={clearFilter}>
                {t('Show all photos')}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          photos
        )}
      </LibrarySides>
    </>
  );
}
