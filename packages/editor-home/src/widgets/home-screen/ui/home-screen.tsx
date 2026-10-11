'use client';

import {
  FeedbackButton,
  forgetWork,
  loadWorks,
  openNewCanvas,
  openPhotosFromPicker,
  openSample,
  openWork,
  Place,
  placeFilled,
  type Sample,
  SettingsButton,
  showShelf,
  useHomeShelf,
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
import { Tabs, TabsList, TabsTrigger } from '@photo/ui/components/tabs';
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { useSamples } from '../../../entities/sample';
import { MadeBadge } from './badges';
import { HomeCard } from './home-card';
import { HomeStyle } from './home-style';
import { Masonry } from './masonry';

type Shelf = 'recent' | 'samples';

/** Where Home was scrolled when a photo took its place: Home again starts there. */
let left: { shelf: Shelf; top: number } | null = null;

/** One of the two ways in that need no AI: a word and its key. */
function WayIn({
  keys,
  onClick,
  children,
}: {
  keys: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-baseline gap-2 rounded-md text-[13px] whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:py-[13px]"
    >
      {children}
      {/* A phone has no keys to press. */}
      <span className="font-mono text-[11px] text-faint max-sm:hidden">
        {keys}
      </span>
    </button>
  );
}

/**
 * Home (designs 01, 01b, 18): the hero's place at the top (the orb on
 * desktop, the site's heading on the web), the two ways in that need no AI
 * (Open a photo ⌘O, New canvas ⌘N), then Recent and Samples in a masonry,
 * then the route's own `content`. Scrolling fades the words away and the
 * cards rise over where they were. With no works yet, only Samples, peeking
 * below the first screen.
 */
export function HomeScreen({ content }: { content: ReactNode }) {
  const t = useT();
  const works = useWorksStore((s) => s.works);
  const samples = useSamples();
  const shelf = useHomeShelf((s) => s.shelf);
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

  // ⌘O and ⌘N, while Home shows.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.shiftKey) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'o') {
        event.preventDefault();
        void openPhotosFromPicker();
      } else if (key === 'n') {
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
  const firstRun = works !== null && works.length === 0;
  const showing: Shelf = firstRun ? 'samples' : shelf;

  // Back from a photo: the shelf where it was opened, scrolled as it was,
  // once; another shelf picked meanwhile starts at its top as ever.
  const [back] = useState(() => left);
  const [firstShelf] = useState(shelf);
  const [returned, setReturned] = useState(false);
  if (!returned && shelf !== firstShelf) setReturned(true);
  const startAt = !returned && back?.shelf === showing ? back.top : undefined;
  const shown = useRef({ showing, scroller });
  useLayoutEffect(() => {
    shown.current = { showing, scroller };
  });
  useLayoutEffect(
    () => () => {
      const { showing: last, scroller: element } = shown.current;
      left = element ? { shelf: last, top: element.scrollTop } : null;
    },
    [],
  );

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
          <ContextMenuItem onClick={() => void forgetWork(work.id)}>
            {t('Remove from Recent')}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    );
  };

  const sampleCard = (sample: Sample) => (
    <HomeCard
      picture={sample.thumbnail}
      name={sample.name}
      caption={sample.made === 'ai' ? t('Made with AI') : t('Edited by hand')}
      label={
        sample.made === 'ai'
          ? t('{name}, made with AI', { name: sample.name })
          : t('{name}, edited by hand', { name: sample.name })
      }
      badge={<MadeBadge made={sample.made} />}
      busy={opening === `sample:${sample.id}`}
      onClick={() => void open(`sample:${sample.id}`, () => openSample(sample))}
    />
  );

  const grid = loading ? null : showing === 'recent' ? (
    <Masonry
      key="recent"
      items={works}
      keyOf={(work) => work.id}
      aspectOf={(work) => work.width / work.height}
      scroller={scroller}
      startAt={startAt}
      onStarted={() => setReturned(true)}
      label={t('Recent')}
    >
      {workCard}
    </Masonry>
  ) : samples?.length ? (
    <Masonry
      key="samples"
      items={samples}
      keyOf={(sample) => sample.id}
      aspectOf={(sample) => sample.aspect}
      scroller={scroller}
      startAt={startAt}
      onStarted={() => setReturned(true)}
      label={t('Samples')}
    >
      {sampleCard}
    </Masonry>
  ) : samples ? (
    <Empty className="border border-dashed border-border">
      <EmptyHeader>
        <EmptyTitle>{t('No samples yet')}</EmptyTitle>
        <EmptyDescription>
          {t('Open a photo or start a new canvas above.')}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  ) : null;

  const count = (n: number | undefined) => (
    <span className="inline-block min-w-[2ch] font-mono text-[11px] text-faint">
      {n ?? ''}
    </span>
  );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-deep font-studio text-foreground">
      <HomeStyle />
      <div className="absolute top-2 right-3 z-20 flex gap-0.5">
        <FeedbackButton className="size-8 rounded-[10px] text-muted-foreground pointer-coarse:size-10" />
        <SettingsButton className="size-8 rounded-[10px] text-muted-foreground pointer-coarse:size-10" />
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
              <h1 className="home-fade m-0 text-center text-[30px] font-light tracking-[-0.02em] [overflow-wrap:anywhere]">
                {t('What are we making?')}
              </h1>
            )}
          </div>
          <div className="home-fade flex flex-wrap items-center justify-center gap-x-7 gap-y-2">
            <WayIn keys="⌘O" onClick={() => void openPhotosFromPicker()}>
              {t('Open a photo')}
            </WayIn>
            <WayIn keys="⌘N" onClick={openNewCanvas}>
              {t('New canvas')}
            </WayIn>
          </div>
        </div>

        <div className="relative z-10 px-4 pb-16 sm:px-16">
          <div className="flex min-h-8 flex-wrap items-center gap-x-[18px] gap-y-1">
            {loading ? null : firstRun ? (
              <h2 className="m-0 text-[15px] font-normal whitespace-nowrap">
                {t('Samples')}
              </h2>
            ) : (
              <Tabs
                value={shelf}
                onValueChange={(value) => showShelf(value as Shelf)}
              >
                <TabsList
                  variant="line"
                  aria-label={t('Home')}
                  className="h-8 gap-[18px] p-0"
                >
                  <TabsTrigger
                    value="recent"
                    className="h-8 flex-none items-baseline gap-[7px] px-0 text-[15px] font-normal text-faint after:hidden data-active:text-foreground dark:text-faint dark:data-active:text-foreground"
                  >
                    {t('Recent')}
                    {count(works?.length)}
                  </TabsTrigger>
                  <TabsTrigger
                    value="samples"
                    className="h-8 flex-none items-baseline gap-[7px] px-0 text-[15px] font-normal text-faint after:hidden data-active:text-foreground dark:text-faint dark:data-active:text-foreground"
                  >
                    {t('Samples')}
                    {count(samples?.length)}
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            )}
            {!loading && showing === 'samples' ? (
              <p className="m-0 min-w-0 flex-1 text-faint max-sm:basis-full">
                {t('Open one to see how it was made, then make it yours.')}
              </p>
            ) : null}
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
