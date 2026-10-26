'use client';

import {
  FeedbackButton,
  forgetWork,
  isTypingTarget,
  keyCommand,
  loadWorks,
  openNewCanvas,
  openPhotosFromPicker,
  openWork,
  PHOTO_KEYS,
  Place,
  placeFilled,
  SettingsButton,
  shortenMiddle,
  translate,
  useKeyLabels,
  useT,
  useWorksStore,
  type Work,
  whenText,
} from '@photo/editor';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@photo/ui/components/context-menu';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@photo/ui/components/empty';
import { toast } from '@photo/ui/components/toast';
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { keepScroll } from '../lib/keep-scroll';
import { HomeCard } from './home-card';
import { HomeStyle } from './home-style';
import { Masonry } from './masonry';

/** Where Home was scrolled when a photo took its place: Home again starts there. */
let left = 0;

/**
 * Takes a work off Recent, and says that it did (and when something it
 * left on the device stayed), or why it couldn't.
 */
async function removeFromRecent(work: Work) {
  const name = shortenMiddle(work.name);
  let whole: boolean;
  try {
    whole = await forgetWork(work.id);
  } catch {
    toast.add({
      type: 'error',
      title: translate('Couldn’t remove {name} from Recent', { name }),
      description: translate('Try again.'),
    });
    return;
  }
  toast.add(
    whole
      ? {
          type: 'success',
          title: translate('Removed {name} from Recent', { name }),
        }
      : {
          type: 'warning',
          title: translate('Removed {name} from Recent', { name }),
          description: translate(
            'A collection or this device’s link to its file may still mention it.',
          ),
        },
  );
}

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
        <span className="font-mono text-2xs text-faint max-sm:hidden">
          {keys}
        </span>
      ) : null}
    </button>
  );
}

/**
 * Home (designs 01, 01b, 18): the hero's place at the top (the orb on
 * desktop, the site's heading on the web), the two ways in that need no AI
 * (Open a photo ⌘O, New canvas ⌘N), then Recent in a masonry, then the
 * route's own `content`. Scrolling fades the words away and the cards rise
 * over where they were.
 */
export function HomeScreen({ content }: { content: ReactNode }) {
  const t = useT();
  const keyOf = useKeyLabels();
  const works = useWorksStore((s) => s.works);
  const [opening, setOpening] = useState<string | null>(null);
  // In state, not a ref: the grid measures itself against it once it is there.
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);

  // The works kept on this device, read again when the window comes back.
  useEffect(() => {
    void loadWorks();
    const again = () => {
      if (document.visibilityState === 'visible') void loadWorks();
    };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, []);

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

  const open = async (id: string, how: () => unknown) => {
    if (opening) return;
    setOpening(id);
    try {
      await how();
    } finally {
      setOpening(null);
    }
  };

  const loading = works === null;

  // Back from a photo: Home scrolled as it was, once its content can hold
  // that, and kept there through the layout's changes until the person
  // scrolls. The grid says when its cards are set (before the virtualizer
  // hears the scroll, so the cards there draw in the first frame); any
  // other change of size, the observer.
  const kept = useRef<ReturnType<typeof keepScroll>>(null);
  useLayoutEffect(() => {
    if (!scroller) return;
    const keeping = keepScroll(scroller, left);
    kept.current = keeping;
    const observer = new ResizeObserver(keeping.settle);
    observer.observe(scroller);
    for (const part of scroller.children) observer.observe(part);
    return () => {
      observer.disconnect();
      kept.current = null;
      left = keeping.stop();
    };
  }, [scroller]);

  const workCard = (work: Work) => {
    const when = whenText(work.updatedAt, t);
    const caption = work.editedBy
      ? t('Edited with {agent} · {when}', { agent: work.editedBy, when })
      : when;
    return (
      <ContextMenu>
        <ContextMenuTrigger className="size-full">
          <HomeCard
            picture={work.thumbUrl}
            name={work.name}
            caption={caption}
            label={t('{name}, {when}', { name: work.name, when: caption })}
            busy={opening === work.id}
            onClick={() => void open(work.id, () => openWork(work.id))}
          />
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onClick={() => void removeFromRecent(work)}>
            {t('Remove from Recent')}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    );
  };

  const grid = loading ? null : works.length ? (
    <Masonry
      items={works}
      keyOf={(work) => work.id}
      aspectOf={(work) => work.width / work.height}
      scroller={scroller}
      onLayout={() => kept.current?.settle()}
      label={t('Recent')}
    >
      {workCard}
    </Masonry>
  ) : (
    <Empty className="border border-dashed border-border">
      <EmptyHeader>
        <EmptyTitle>{t('Nothing here yet')}</EmptyTitle>
        <EmptyDescription>
          {t('Open a photo or start a new canvas above.')}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );

  const count = (n: number | undefined) => (
    <span className="inline-block min-w-[2ch] font-mono text-2xs text-faint">
      {n ?? ''}
    </span>
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-deep font-studio text-foreground">
      <HomeStyle />
      <div className="absolute top-2 right-3 z-20 flex gap-0.5">
        <FeedbackButton className="size-8 rounded-lg text-muted-foreground pointer-coarse:size-11" />
        <SettingsButton className="size-8 rounded-lg text-muted-foreground pointer-coarse:size-11" />
      </div>
      <div
        ref={setScroller}
        className="home-scroll min-h-0 flex-1 scrollbar-thin overflow-x-hidden overflow-y-auto scrollbar-thumb-border scrollbar-track-transparent [container-type:size]"
      >
        <div className="home-intro top-0 flex h-[calc(100cqh-124px)] min-h-[22rem] flex-col items-center gap-5 px-4 pb-[72px]">
          <div className="relative flex min-h-0 w-full flex-1 flex-col items-center justify-end">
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

        <div className="relative z-10 px-4 pb-16 sm:px-16">
          <div className="flex min-h-8 flex-wrap items-center gap-x-[18px] gap-y-1">
            {loading ? null : (
              <h2 className="m-0 flex items-baseline gap-[7px] text-md font-normal whitespace-nowrap">
                {t('Recent')}
                {count(works.length)}
              </h2>
            )}
          </div>
          <div className="mt-4">{grid}</div>
        </div>

        {content ? (
          <div className="relative z-10 bg-deep">{content}</div>
        ) : null}
      </div>
    </div>
  );
}
