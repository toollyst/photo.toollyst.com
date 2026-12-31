'use client';

import {
  type BookSettings,
  type CollageSettings,
  collagePages,
  type PrintPhoto,
  type PrintSettings,
  type SlideshowSettings,
  type WebGallerySettings,
} from '@photo/doc';
import { renderEngine } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { type ReactNode, useEffect, useMemo, useState } from 'react';

import { msg, translate, useT } from '../../../shared/i18n';
import { pickFiles } from '../../../shared/lib/pick-files';
import { printer } from '../../../shared/platform';
import { SplitDialog, SplitScreen } from '../../../shared/ui/split-dialog';
import { Stage } from '../../../shared/ui/split-stage';
import { swapped } from '../lib/order';
import {
  KIND_IDS,
  type KindId,
  kindOf,
  type PageSettings,
  type PageView,
  pagesCutNear,
} from '../model/page-kinds';
import { keepLast, lastKind, lastSettings } from '../model/page-templates';
import { closePages, usePagesAsk } from '../model/pages-ask';
import { openCollage, printPages, savePages } from '../model/pages-run';
import { BeforeAfterView } from './before-after-view';
import { CollageForm } from './collage-form';
import { GalleryView } from './gallery-view';
import {
  BeforeAfterForm,
  BookForm,
  GalleryForm,
  type Music,
  PrintForm,
  SlideshowForm,
} from './page-settings';
import { PagesView } from './pages-view';
import { SlideshowView } from './slideshow-view';
import { Templates } from './templates';
import { useMakers, usePagePhotos } from './use-pages';

/** As large as a page is drawn on the screen, and one in the row. */
const SHOWN = 1400;
const SMALL = 160;
/** Printed coarser than this, a photo looks soft in the hand. */
const COARSE = 150;

const NOTHING: readonly PrintPhoto[] = [];
const NO_PAGES: readonly PageView[] = [];

const WHAT: Record<KindId, string> = {
  print: msg('Pages for a printer, or to keep as a file.'),
  book: msg('Pages to be bound: a PDF any printer of books takes.'),
  slideshow: msg('One photo after another, with music, as a video.'),
  gallery: msg('A site of the photos that opens anywhere.'),
  'before-after': msg('Each photo as it came and as it is, in one picture.'),
  collage: msg('The photos laid out together in one picture.'),
};

const SAVE: Record<KindId, string> = {
  print: msg('Save as a file…'),
  book: msg('Save the book…'),
  slideshow: msg('Save the slideshow…'),
  gallery: msg('Save the gallery…'),
  'before-after': msg('Save the pictures…'),
  collage: msg('Save the collage…'),
};

/** Whether it comes to more than one file. */
function isSeveral(
  kind: KindId,
  settings: PageSettings[KindId],
  pages: number,
  photos: number,
): boolean {
  if (kind === 'gallery') return true;
  if (kind === 'before-after') return photos > 1;
  if (kind === 'slideshow') return false;
  if (kind === 'collage') return pages > 1;
  const { format } = settings as PrintSettings | BookSettings;
  if (format === 'jpeg') return pages > 1;
  if (kind === 'print') return false;
  const { cover, coverApart } = settings as BookSettings;
  return !!cover && coverApart;
}

/** How coarse the coarsest photo of a print comes out, in its pixels an inch. */
function coarsest(
  pages: readonly PageView[],
  photos: readonly PrintPhoto[],
  { page }: PrintSettings,
): number {
  const inch = { in: 1, cm: 2.54, mm: 25.4 }[page.unit];
  return Math.min(
    ...pages.flatMap(({ slots, width }) =>
      slots.map((slot) => {
        const { size } = photos[slot.photo];
        const inches = (slot.width / width) * (page.width / inch);
        // Turned on the page or not, its nearer side is what counts.
        const isTurned =
          size.width > size.height !== slot.width > slot.height &&
          size.width !== size.height;
        return (isTurned ? size.height : size.width) / inches;
      }),
    ),
  );
}

function PagesScreen({
  asked,
}: {
  asked: { ids: readonly string[]; kind?: KindId };
}) {
  const t = useT();
  const [kind, setKind] = useState<KindId>(() => asked.kind ?? lastKind());
  const [ids, setIds] = useState(asked.ids);
  const [all, setAll] = useState<Partial<PageSettings>>({});
  const [at, setAt] = useState(0);
  const [music, setMusic] = useState<Music | null>(null);
  const { photos: read, failed } = usePagePhotos(asked.ids);
  // What draws them is the same whatever their order.
  const known = useMemo(() => (read ? [...read.values()] : null), [read]);
  const makers = useMakers(known);
  const photos = useMemo(
    () =>
      read
        ? ids.flatMap((id) => {
            const photo = read.get(id);
            return photo ? [photo] : [];
          })
        : NOTHING,
    [ids, read],
  );
  useEffect(
    () => () => {
      if (music) URL.revokeObjectURL(music.url);
    },
    [music],
  );

  const settings = useMemo(() => {
    const now = all[kind] ?? lastSettings(kind);
    // One that was behind them the last time may be none of these.
    const { backdrop } = now as SlideshowSettings;
    return backdrop && !ids.includes(backdrop.photo)
      ? { ...now, backdrop: null }
      : now;
  }, [all, kind, ids]) as PageSettings[KindId];
  const set = (next: PageSettings[KindId]) =>
    setAll((before) => ({ ...before, [kind]: next }));
  const change = (next: object) =>
    set(kindOf(kind).normalize({ ...settings, ...next }, settings));

  const pages = useMemo(() => {
    const { pages: of } = kindOf(kind);
    return of && photos.length ? of(settings, photos, SHOWN) : NO_PAGES;
  }, [kind, settings, photos]);
  const small = useMemo(() => {
    const { pages: of } = kindOf(kind);
    return of && photos.length ? of(settings, photos, SMALL) : NO_PAGES;
  }, [kind, settings, photos]);
  const page = Math.min(at, Math.max(0, pages.length - 1));
  /** A collage as large as it will be made. */
  const whole =
    kind === 'collage' && photos.length
      ? collagePages(settings as CollageSettings, photos)[page]
      : null;
  const hasCover = kind === 'book' && !!(settings as BookSettings).cover;

  const nameOf = (index: number) => {
    if (kind === 'slideshow') return t('Slide {number}', { number: index + 1 });
    if (hasCover && !index) return t('The cover');
    return t('Page {number}', { number: index + 1 - (hasCover ? 1 : 0) });
  };
  const swap = (from: number, to: number) =>
    setIds((before) => swapped(before, from, to));

  const note = () => {
    const count =
      pages.length === 1
        ? t('1 page')
        : t('{count} pages', { count: pages.length });
    if (kind === 'book') {
      const near = pagesCutNear(settings as BookSettings, photos);
      if (near.length) {
        return (
          <span role="alert" className="text-destructive">
            {t('Words may be cut off: {pages}', {
              pages: near.slice(0, 4).map(nameOf).join(', '),
            })}
          </span>
        );
      }
      return count;
    }
    if (kind === 'collage') {
      const { width, height } = whole ?? pages[page] ?? { width: 0, height: 0 };
      return `${count} · ${width} × ${height}`;
    }
    const ppi = pages.length
      ? coarsest(pages, photos, settings as PrintSettings)
      : COARSE;
    return ppi < COARSE
      ? t('{pages} · the coarsest photo is {ppi} ppi, and may look soft', {
          pages: count,
          ppi: Math.round(ppi),
        })
      : count;
  };

  const pickMusic = async () => {
    const [file] = await pickFiles({ accept: 'audio/*', multiple: false });
    if (!file) return;
    try {
      const music = await renderEngine.openMedia(file);
      const { duration, sound } = music.info;
      music.close();
      if (!sound) throw new Error('There is no sound in it.');
      setMusic({ file, url: URL.createObjectURL(file), seconds: duration });
    } catch {
      toast.add({
        type: 'error',
        title: translate('This music couldn’t be read'),
      });
    }
  };

  const isReady =
    photos.length > 0 && (kindOf(kind).pages === null || pages.length > 0);
  const go = (run: () => Promise<unknown>) => {
    if (!isReady) return null;
    return () => {
      keepLast(kind, settings);
      closePages();
      void run();
    };
  };
  const plan = { id: kind, ids, settings, music: music?.file };
  const save = {
    label: t(SAVE[kind]),
    run: go(() =>
      savePages(plan, isSeveral(kind, settings, pages.length, ids.length)),
    ),
  };
  const isPrinted = kind === 'print' && !!printer();

  const views: Record<KindId, () => ReactNode> = {
    print: () => (
      <PagesView
        pages={pages}
        small={small}
        photos={photos}
        makers={makers}
        at={page}
        onAt={setAt}
        onSwap={swap}
        nameOf={nameOf}
        note={note()}
      />
    ),
    book: () => views.print(),
    slideshow: () => (
      <SlideshowView
        slides={pages}
        small={small}
        settings={settings as SlideshowSettings}
        photos={photos}
        makers={makers}
        music={music}
        at={page}
        onAt={setAt}
        onSwap={swap}
        nameOf={nameOf}
      />
    ),
    gallery: () => (
      <GalleryView
        photos={photos}
        settings={settings as WebGallerySettings}
        makers={makers}
      />
    ),
    'before-after': () => (
      <BeforeAfterView
        ids={ids}
        settings={settings as PageSettings['before-after']}
      />
    ),
    collage: () => views.print(),
  };
  const forms: Record<KindId, () => ReactNode> = {
    print: () => (
      <PrintForm settings={settings as PrintSettings} onChange={change} />
    ),
    book: () => (
      <BookForm
        settings={settings as BookSettings}
        onChange={change}
        photos={photos}
        page={{
          opening: pages[page]?.opening ?? null,
          number: page + (hasCover ? 0 : 1),
        }}
      />
    ),
    slideshow: () => (
      <SlideshowForm
        settings={settings as SlideshowSettings}
        onChange={change}
        photos={photos}
        music={music}
        onPickMusic={() => void pickMusic()}
        onNoMusic={() => setMusic(null)}
      />
    ),
    gallery: () => (
      <GalleryForm
        settings={settings as WebGallerySettings}
        onChange={change}
      />
    ),
    'before-after': () => (
      <BeforeAfterForm
        settings={settings as PageSettings['before-after']}
        onChange={change}
      />
    ),
    collage: () => (
      <CollageForm settings={settings as CollageSettings} onChange={change} />
    ),
  };

  return (
    <SplitScreen
      title={t('Print, book, slideshow')}
      description={t(WHAT[kind])}
      head={
        <ToggleGroup
          aria-label={t('What they are made into')}
          value={[kind]}
          onValueChange={(value) => {
            const [next] = value as KindId[];
            if (!next) return;
            setKind(next);
            setAt(0);
          }}
          variant="outline"
          className="max-w-full scrollbar-none justify-start overflow-x-auto"
        >
          {KIND_IDS.map((id) => (
            <ToggleGroupItem
              key={id}
              value={id}
              className="shrink-0 px-3 whitespace-nowrap pointer-coarse:h-11"
            >
              {t(kindOf(id).name)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      }
      photos={
        <div
          data-pages-view={kind}
          className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 px-5 pb-4 max-sm:h-[42dvh] max-sm:flex-none max-sm:px-3 max-sm:pb-2"
        >
          {photos.length ? (
            views[kind]()
          ) : (
            <Stage width={3} height={2} isBusy={!failed} failed={failed}>
              {null}
            </Stage>
          )}
        </div>
      }
      submit={
        isPrinted
          ? {
              label: t('Print…'),
              run: go(() =>
                printPages({
                  id: 'print',
                  ids,
                  settings: settings as PrintSettings,
                }),
              ),
            }
          : save
      }
      other={
        isPrinted
          ? save
          : kind === 'collage'
            ? {
                label: t('As a new photo'),
                run: go(() =>
                  openCollage({
                    id: 'collage',
                    ids,
                    settings: settings as CollageSettings,
                  }),
                ),
              }
            : undefined
      }
      onClose={closePages}
    >
      <Templates key={kind} id={kind} settings={settings} onChange={set} />
      {forms[kind]()}
    </SplitScreen>
  );
}

/**
 * Photos made into pages, open or not: what comes of them on the left as
 * it will be, and on the right the templates and all that can be set. It
 * goes on after the dialog closes.
 */
export function PagesDialog() {
  const asked = usePagesAsk((s) => s.asked);
  return (
    <SplitDialog open={!!asked} onClose={closePages}>
      {asked ? <PagesScreen asked={asked} /> : null}
    </SplitDialog>
  );
}
