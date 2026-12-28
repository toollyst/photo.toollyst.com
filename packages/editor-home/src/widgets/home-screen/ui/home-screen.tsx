'use client';

import {
  cn,
  FeedbackButton,
  isTypingTarget,
  keyCommand,
  openNewCanvas,
  openPhotosFromPicker,
  PHOTO_KEYS,
  Place,
  placeFilled,
  SettingsButton,
  useKeyLabels,
  useT,
} from '@photo/editor';
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { ImportButton } from '../../../features/import-photos';
import { goToPlace, Library, openPicked } from '../../../features/library';
import { PhotoLook } from '../../../features/look';
import { People } from '../../../features/people';
import { InfoPanel } from '../../../features/photo-info';
import { useLook } from '../../../shared/model/look';
import { KEY_LABEL } from './home-boot';
import { HomeStyle } from './home-style';

/** Where Home was scrolled when a photo took its place: Home again starts there. */
let left: number | null = null;

/** How far past the screen the photos are before what greets rests, in px. */
const COVERED = 200;

/** What is said of photos: beside them, and beside one looked at large. */
const infoOf = (ids: readonly string[]) => <InfoPanel ids={ids} />;

/** The photos someone is in. */
const showPerson = (name: string) => goToPlace({ kind: 'person', name });

/** One of the two ways in that need no AI: a word and its key. */
function WayIn({
  keys,
  onClick,
  children,
}: {
  /** Its key as shown; none when the person took it away. */
  keys?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-baseline gap-2 rounded-md text-(length:--text-ui) whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:py-[13px]"
    >
      {children}
      {/* A phone has no keys to press. */}
      {keys ? (
        <span
          {...KEY_LABEL}
          suppressHydrationWarning
          className="font-mono text-2xs text-faint max-sm:hidden"
        >
          {keys}
        </span>
      ) : null}
    </button>
  );
}

/**
 * Home (designs 01, 01b, 18): the hero's place at the top (the orb on
 * desktop, the site's heading on the web), the two ways in that need no AI
 * (Open a photo ⌘O, New canvas ⌘N), then every photo kept (`Library`), then
 * the route's own `content`. Scrolling fades the words away and the cards rise
 * over where they were.
 */
export function HomeScreen({ content }: { content: ReactNode }) {
  const t = useT();
  const keyOf = useKeyLabels();
  // In state, not a ref: the grid measures itself against it once it is there.
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);

  // Open a photo and New canvas (⌘O, ⌘N by default), while Home shows.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      // A key bound without ⌘ or ⌥ is the words' while typing.
      const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
      if (plain && isTypingTarget(event.target)) return;
      const id = keyCommand(event);
      if (id === PHOTO_KEYS.open.id) {
        event.preventDefault();
        void openPhotosFromPicker();
      } else if (id === PHOTO_KEYS.newCanvas.id) {
        event.preventDefault();
        openNewCanvas();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Photos looked at large are over all of it.
  const isLooking = useLook((s) => s.set !== null);

  // Back from a photo: Home scrolled as it was, once.
  const [startAt, setStartAt] = useState(() => left ?? undefined);
  // The photos are all over what greets: it rests, its orb too, until they
  // are nearly past it again.
  const [isCovered, setIsCovered] = useState(false);
  useEffect(() => {
    if (!scroller) return;
    const look = () =>
      setIsCovered(scroller.scrollTop > scroller.clientHeight + COVERED);
    look();
    scroller.addEventListener('scroll', look, { passive: true });
    return () => scroller.removeEventListener('scroll', look);
  }, [scroller]);

  const shown = useRef(scroller);
  useLayoutEffect(() => {
    shown.current = scroller;
  });
  useLayoutEffect(
    () => () => {
      left = shown.current?.scrollTop ?? null;
    },
    [],
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-deep font-studio text-foreground">
      <HomeStyle />
      <PhotoLook onOpen={openPicked} info={infoOf} />
      <div
        inert={isLooking}
        className="absolute top-2 right-3 z-20 flex gap-0.5"
      >
        <FeedbackButton className="size-8 rounded-lg text-muted-foreground pointer-coarse:size-11" />
        <SettingsButton className="size-8 rounded-lg text-muted-foreground pointer-coarse:size-11" />
      </div>
      <div
        ref={setScroller}
        inert={isLooking}
        className={cn(
          'home-scroll min-h-0 flex-1 scrollbar-thin overflow-x-hidden overflow-y-auto scrollbar-thumb-border scrollbar-track-transparent [container-type:size]',
          isLooking && 'invisible',
        )}
      >
        <div className="home-intro top-0 flex h-[calc(100cqh-124px)] min-h-[22rem] flex-col items-center gap-5 px-4 pb-[72px]">
          <div
            className={cn(
              'relative flex min-h-0 w-full flex-1 flex-col items-center justify-end',
              isCovered && '*:hidden',
            )}
          >
            {placeFilled('home-hero') ? (
              <Place name="home-hero" />
            ) : (
              <h1 className="home-fade m-0 text-center text-(length:--text-display) font-light tracking-[-0.02em] [overflow-wrap:anywhere]">
                {t('What are we making?')}
              </h1>
            )}
          </div>
          <div className="home-fade flex flex-wrap items-center justify-center gap-x-7 gap-y-2">
            <WayIn
              keys={keyOf(PHOTO_KEYS.open.id)}
              onClick={() => void openPhotosFromPicker()}
            >
              {t('Open a photo')}
            </WayIn>
            <WayIn
              keys={keyOf(PHOTO_KEYS.newCanvas.id)}
              onClick={openNewCanvas}
            >
              {t('New canvas')}
            </WayIn>
          </div>
        </div>

        <div className="relative z-10 px-4 pb-16 sm:px-8">
          <Library
            scroller={scroller}
            startAt={startAt}
            onStarted={() => setStartAt(undefined)}
            info={infoOf}
            faces={<People onPerson={showPerson} />}
          >
            <ImportButton />
          </Library>
        </div>

        {content ? (
          <div className="relative z-10 bg-deep">{content}</div>
        ) : null}
      </div>
    </div>
  );
}
