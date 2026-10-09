'use client';

import { AiMark, DotOrb } from '@photo/ai-scene';
import { definePanel, msg, useLocalePath, useT } from '@photo/editor';
import { Link } from '@photo/editor/host';
import { buttonVariants } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { LaptopIcon } from 'lucide-react';

// The web's way to the desktop app (docs/release-plan.md §1): the AI edits
// with you there, so where the app's Home starts with AI, the web's points
// to the app. Its page is the site's /desktop.

const DESKTOP_PATH = '/desktop';

/**
 * Home's top on the web (`home-hero`): the AI's orb, still, the question,
 * and the Mac app in place of Start with AI. The page's own heading is in
 * the route's text below, so the question here is no heading. Home scrolls
 * it as on desktop: the words fade (`home-fade`), the orb dims (`home-dim`).
 */
function WebHomeHero() {
  const t = useT();
  const path = useLocalePath();
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-end">
      <div className="relative flex flex-col items-center gap-5">
        <div
          aria-hidden
          className="home-dim pointer-events-none absolute bottom-[calc(100%+4.5vh)] left-1/2 -translate-x-1/2"
        >
          <DotOrb state="off" />
        </div>
        <div className="home-fade flex flex-col items-center gap-5">
          <p className="m-0 text-center text-[30px] font-light tracking-[-0.02em] [overflow-wrap:anywhere]">
            {t('What are we making?')}
          </p>
          <Link
            href={path(DESKTOP_PATH)}
            className={cn(
              buttonVariants(),
              'h-12 gap-2.5 rounded-full pr-6 pl-5 text-[15px]',
            )}
          >
            <AiMark />
            {t('Make it with AI in the Mac app')}
          </Link>
        </div>
      </div>
    </div>
  );
}

/** The Mac app's way in on the web: Home's top. */
export const desktopAppPanel = definePanel({
  id: 'desktop-app',
  title: msg('Mac app'),
  icon: LaptopIcon,
  places: { 'home-hero': WebHomeHero },
});

/** A sample's "Make one with my photo" on the web: the Mac app's page. */
export const DESKTOP_APP_PATH = DESKTOP_PATH;
