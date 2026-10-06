'use client';

import { usePhotoStore } from '../../../entities/photo';
import { ViewSwitch } from '../../../features/app-view';
import { CommandPaletteTrigger } from '../../../features/command-palette';
import { FeedbackButton } from '../../../features/send-feedback';
import { ThemeToggle } from '../../../features/theme-toggle';
import { LayoutControls } from '../../../features/workspace-layout';
import { Link } from '../../../shared/host';
import { useLocalePath } from '../../../shared/i18n';
import { Place } from '../../../shared/panels';

function Logo() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-6 text-foreground"
      aria-hidden="true"
    >
      <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="currentColor" />
      <circle
        cx="12"
        cy="12.5"
        r="5"
        fill="none"
        className="stroke-background"
        strokeWidth="2"
      />
      <circle cx="17.5" cy="6.5" r="1.3" className="fill-background" />
    </svg>
  );
}

export function AppHeader() {
  const path = useLocalePath();
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b bg-sidebar px-3 lg:h-11">
      <Link
        href={path('/')}
        onClick={() => usePhotoStore.getState().showStart()}
        className="flex items-center gap-2 rounded-lg text-sm font-bold tracking-tight"
      >
        <Logo />
        <span>
          toollyst{' '}
          <span className="font-medium text-muted-foreground">photo</span>
        </span>
      </Link>
      <ViewSwitch />
      <div className="flex min-w-0 flex-1 justify-end lg:justify-center">
        <CommandPaletteTrigger />
      </div>
      <LayoutControls className="pro-only max-lg:hidden" />
      <Place name="header" />
      <FeedbackButton />
      <ThemeToggle />
    </header>
  );
}
