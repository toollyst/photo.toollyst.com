'use client';

import {
  appConfig,
  type Photo,
  usePhotoStore,
  useStageView,
  useT,
  zoomStage,
} from '@photo/editor';
import {
  Link2Icon,
  Link2OffIcon,
  MaximizeIcon,
  PinIcon,
  PinOffIcon,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { goTogether } from '../../../shared/lib/stage/go-together';
import { BarTile, GlassBar } from '../../../shared/ui/glass';
import { LookedAt } from '../../../shared/ui/stage/looked-at';
import { useScreens } from '../model/screens';

const SCREEN = 'second-screen';
const TILE = 'size-8 pointer-coarse:size-11';

/**
 * A sheet of this page's for another. Its rules are written out: a window
 * opened empty may never ask for a file. Another origin's can't be read,
 * and is asked for there (the fonts of a few labels).
 */
function sheetFor(page: Document, own: HTMLStyleElement | HTMLLinkElement) {
  try {
    const rules = own.sheet?.cssRules;
    if (rules) {
      const style = page.createElement('style');
      style.textContent = Array.from(rules, (rule) => rule.cssText).join('\n');
      return style;
    }
  } catch {}
  return page.importNode(own, true);
}

/**
 * The editor's looks in the other window: its styles as they come, and light
 * or dark. Whether they are there, before which nothing in it has its size.
 */
function useLooks(there: Window): boolean {
  const [dressed, setDressed] = useState(false);
  useLayoutEffect(() => {
    const page = there.document;
    const copied = new Set<Node>();
    const copy = () => {
      for (const own of document.head.querySelectorAll<
        HTMLStyleElement | HTMLLinkElement
      >('style, link[rel="stylesheet"]')) {
        if (copied.has(own)) continue;
        copied.add(own);
        page.head.append(sheetFor(page, own));
      }
    };
    const dress = () => {
      const { className, lang, style } = document.documentElement;
      Object.assign(page.documentElement, { className, lang });
      page.documentElement.style.cssText = style.cssText;
      page.body.className = `${document.body.className} h-dvh overflow-hidden`;
    };
    copy();
    dress();
    setDressed(true);
    const styles = new MutationObserver(copy);
    styles.observe(document.head, { childList: true });
    const looks = new MutationObserver(dress);
    looks.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style', 'lang'],
    });
    return () => {
      styles.disconnect();
      looks.disconnect();
    };
  }, [there]);
  return dressed;
}

/** How many of its screen's pixels are one CSS pixel there. */
function useRatioOf(there: Window): number {
  const [ratio, setRatio] = useState(() => there.devicePixelRatio || 1);
  useEffect(() => {
    const read = () => setRatio(there.devicePixelRatio || 1);
    there.addEventListener('resize', read);
    const query = there.matchMedia(`(resolution: ${ratio}dppx)`);
    query.addEventListener('change', read);
    return () => {
      there.removeEventListener('resize', read);
      query.removeEventListener('change', read);
    };
  }, [there, ratio]);
  return ratio;
}

/** The photo worked on, large in a window of its own: on another screen it is all there is to see. */
function Inside({ photo, there }: { photo: Photo; there: Window }) {
  const t = useT();
  const dressed = useLooks(there);
  const ratio = useRatioOf(there);
  /** Kept there while another is worked on here. */
  const [kept, setHeld] = useState<string | null>(null);
  const held = usePhotoStore((s) => (kept && s.photos[kept] ? kept : null));
  const [linked, setLinked] = useState(false);
  const shown = held ?? photo.id;
  const fitted = useStageView((s) => (s.views[SCREEN]?.zoom ?? null) === null);
  const name = usePhotoStore((s) => s.photos[shown]?.name ?? photo.name);
  useEffect(() => {
    there.document.title = `${name} · ${appConfig.name}`;
  }, [there, name]);
  useEffect(
    () => (linked ? goTogether(photo.id, SCREEN) : undefined),
    [linked, photo.id],
  );
  if (!dressed) return null;
  return createPortal(
    <div
      data-second-screen
      className="group flex h-dvh flex-col bg-background font-studio text-foreground"
    >
      <LookedAt photoId={shown} view={SCREEN} ratio={ratio} className="p-4" />
      <div className="absolute inset-x-2 top-3 z-30 flex justify-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none">
        <GlassBar label={t('The second window')} className="p-1">
          <BarTile
            label={t('Keep this photo here')}
            pressed={held !== null}
            onClick={() => setHeld(held ? null : photo.id)}
            icon={
              held ? (
                <PinOffIcon className="size-4" />
              ) : (
                <PinIcon className="size-4" />
              )
            }
            className={TILE}
          />
          <BarTile
            label={t('Zoom and move the two together')}
            pressed={linked}
            onClick={() => setLinked(!linked)}
            icon={
              linked ? (
                <Link2Icon className="size-4" />
              ) : (
                <Link2OffIcon className="size-4" />
              )
            }
            className={TILE}
          />
          <BarTile
            label={t('Fit on screen')}
            disabled={fitted}
            onClick={() => zoomStage(SCREEN, 'fit')}
            icon={<MaximizeIcon className="size-4" />}
            className={TILE}
          />
        </GlassBar>
      </div>
    </div>,
    there.document.body,
  );
}

/** The second window while there is one: gone with the editor, and the editor told when it is closed. */
export function SecondScreen({ photo }: { photo: Photo }) {
  const there = useScreens((s) => s.second);
  useEffect(() => {
    if (!there) return;
    const gone = () => useScreens.setState({ second: null });
    const close = () => there.close();
    there.addEventListener('pagehide', gone);
    window.addEventListener('pagehide', close);
    return () => {
      there.removeEventListener('pagehide', gone);
      window.removeEventListener('pagehide', close);
    };
  }, [there]);
  return there ? <Inside photo={photo} there={there} /> : null;
}

/** Home again: the window goes with the photo. */
export function closeSecond() {
  const { second } = useScreens.getState();
  second?.close();
  if (second) useScreens.setState({ second: null });
}
