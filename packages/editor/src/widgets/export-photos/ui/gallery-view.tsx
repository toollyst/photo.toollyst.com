'use client';

import {
  type GalleryPhoto,
  type PrintPhoto,
  type WebGallerySettings,
  webGalleryPages,
} from '@photo/doc';
import { Button } from '@photo/ui/components/button';
import { MonitorIcon, SmartphoneIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { PageMaker } from '../../../features/print-photos';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import type { Makers } from './use-pages';

/** A photo's size in a box `long` on its long side, never larger than it is. */
const within = ({ width, height }: PrintPhoto['size'], long: number) => {
  const scale = Math.min(1, long / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

/** As large as a photo's own page needs it here. */
const LARGE = 1200;
/** A thumbnail's. */
const THUMB = 480;
const BLANK = '<!doctype html><html><head></head><body></body></html>';

/** A photo alone, as a file for an `img`. */
async function pictureUrl(maker: PageMaker, photo: PrintPhoto, long: number) {
  const size = within(photo.size, long);
  return maker.draw(
    {
      ...size,
      background: '#ffffff',
      steps: [
        {
          toolId: 'layer:image',
          values: {
            photos: [photo.id],
            placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
            fit: 'stretch',
          },
        },
      ],
    },
    async (on) => {
      const [file] = await on.files([
        {
          toolId: 'layer:encode',
          values: { mode: 'quality', format: 'image/jpeg', quality: 85 },
        },
      ]);
      return URL.createObjectURL(file.blob);
    },
  );
}

/**
 * The gallery's site as it will be, walked by a press: its own pages, with
 * the photos drawn as they come into view.
 */
export function GalleryView({
  photos,
  settings,
  makers,
}: {
  photos: readonly PrintPhoto[];
  settings: WebGallerySettings;
  makers: Makers | null;
}) {
  const t = useT();
  const [path, setPath] = useState('index.html');
  const [isPhone, setPhone] = useState(false);
  const [page, setPage] = useState<Document | null>(null);
  /** The photos drawn, by how large and which: asked for, and there. */
  const asked = useRef(new Set<string>());
  const there = useRef(new Map<string, string>());

  const site = useMemo(() => {
    const of = (each: PrintPhoto, index: number): GalleryPhoto => ({
      facts: each.facts,
      large: { path: `large/${index}`, ...within(each.size, settings.large) },
      thumb: { path: `thumb/${index}`, ...within(each.size, settings.thumb) },
    });
    return new Map(
      webGalleryPages(settings, photos.map(of)).map((each) => [
        each.path,
        each.text,
      ]),
    );
  }, [photos, settings]);
  const shown = site.has(path) ? path : 'index.html';
  const large = Math.min(LARGE, settings.large);

  // biome-ignore lint/correctness/useExhaustiveDependencies: other photos, other files
  useEffect(() => {
    const urls = there.current;
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
      asked.current.clear();
    };
  }, [photos, makers]);

  // Its page put in the frame that is there, so no value moved blinks it.
  useLayoutEffect(() => {
    if (!page || !makers) return;
    const body = /<body>([\s\S]*)<\/body>/.exec(site.get(shown) ?? '')?.[1];
    page.head.innerHTML = '<style></style>';
    const [style] = page.head.children;
    style.textContent = site.get('style.css') ?? '';
    page.body.innerHTML = (body ?? '')
      // Its keys are heard here, and its photos come as they are drawn.
      .replace(/<script[^>]*><\/script>/g, '')
      .replace(/ src="(?:\.\.\/)?((?:large|thumb)\/\d+)"/g, ' data-photo="$1"');
    const show = (image: HTMLElement, url: string) =>
      image.setAttribute('src', url);
    const seen = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          const key = target.getAttribute('data-photo') ?? '';
          if (!isIntersecting || asked.current.has(key)) continue;
          asked.current.add(key);
          const [which, index] = key.split('/');
          const photo = photos[Number(index)];
          const drawing =
            which === 'large'
              ? pictureUrl(makers.sharp, photo, large)
              : pictureUrl(makers.rough, photo, THUMB);
          drawing.then(
            (url) => {
              there.current.set(key, url);
              // The page may have been put in again meanwhile.
              const now = page.querySelector<HTMLElement>(
                `[data-photo="${key}"]`,
              );
              if (now) show(now, url);
            },
            () => asked.current.delete(key),
          );
        }
      },
      { root: page, rootMargin: '200px' },
    );
    for (const image of page.querySelectorAll<HTMLElement>('[data-photo]')) {
      const url = there.current.get(image.dataset.photo ?? '');
      if (url) show(image, url);
      else seen.observe(image);
    }
    return () => seen.disconnect();
  }, [page, site, shown, photos, makers, large]);

  useEffect(() => {
    if (!page) return;
    const go = (link: Element | null | undefined) => {
      const [, next] =
        /^(?:\.\.\/)?((?:photos\/)?[\w-]+\.html)$/.exec(
          link?.getAttribute('href') ?? '',
        ) ?? [];
      if (!next) return;
      setPath(next);
      page.documentElement.scrollTop = 0;
    };
    const press = (event: Event) => {
      const link = (event.target as Element).closest('a');
      if (!link) return;
      event.preventDefault();
      go(link);
    };
    const key = (event: KeyboardEvent) => {
      const rel = { ArrowLeft: 'prev', ArrowRight: 'next' }[event.key];
      if (rel) go(page.querySelector(`nav a[rel=${rel}]`));
    };
    page.addEventListener('click', press);
    page.addEventListener('keydown', key);
    return () => {
      page.removeEventListener('click', press);
      page.removeEventListener('keydown', key);
    };
  }, [page]);

  return (
    <>
      <div className="flex min-h-0 flex-1 justify-center overflow-hidden rounded-lg bg-muted p-3 max-sm:p-1.5">
        <iframe
          title={t('The gallery as it will be')}
          data-gallery-page={shown}
          sandbox="allow-same-origin"
          srcDoc={BLANK}
          onLoad={(event) => setPage(event.currentTarget.contentDocument)}
          className={cn(
            'h-full rounded-sm border-0 bg-white shadow-md',
            isPhone ? 'w-90 max-w-full' : 'w-full',
          )}
        />
      </div>
      <div className="flex min-h-9 items-center gap-2">
        <p className="m-0 min-w-0 flex-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t('Its own pages: press a photo, or the arrow keys.')}
        </p>
        {[false, true].map((phone) => (
          <Button
            key={String(phone)}
            type="button"
            variant={isPhone === phone ? 'secondary' : 'ghost'}
            size="icon-sm"
            aria-pressed={isPhone === phone}
            aria-label={phone ? t('On a phone') : t('On a computer')}
            onClick={() => setPhone(phone)}
            className="pointer-coarse:size-11"
          >
            {phone ? <SmartphoneIcon /> : <MonitorIcon />}
          </Button>
        ))}
      </div>
    </>
  );
}
