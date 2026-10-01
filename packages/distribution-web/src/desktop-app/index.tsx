'use client';

import { definePanel, type RunCommand } from '@photo/editor';
import { Link, useHostNavigate } from '@photo/editor/host';
import { CommandGroup, CommandItem } from '@photo/ui/components/command';
import { cn } from '@photo/ui/lib/utils';
import { LaptopIcon, PlugZapIcon } from 'lucide-react';

// The web's way to the desktop app (docs/ai-and-platform.md §1): the app is
// the full editor with outside agents, so the web points there from the
// header and ⌘K. Its page is the site's /desktop.

const DESKTOP_PATH = '/desktop';

/** In the header, on screens a Mac app is for. */
function GetTheApp({ className }: { className?: string }) {
  return (
    <Link
      href={DESKTOP_PATH}
      className={cn(
        'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 max-lg:hidden',
        className,
      )}
    >
      <LaptopIcon className="size-3.5" />
      Mac app
    </Link>
  );
}

/** ⌘K: the app, and connecting an agent, which only the app does. */
function DesktopAppCommands({ run }: { run: RunCommand }) {
  const navigate = useHostNavigate();
  return (
    <CommandGroup heading="Mac app">
      <CommandItem
        keywords={['desktop', 'download', 'mac', 'app']}
        onSelect={run(() => navigate(DESKTOP_PATH))}
      >
        <LaptopIcon />
        Get the Mac app
      </CommandItem>
      <CommandItem
        keywords={['mcp', 'claude', 'ai', 'agent', 'connections']}
        onSelect={run(() => navigate(`${DESKTOP_PATH}#agents`))}
      >
        <PlugZapIcon />
        Connect an AI agent…
      </CommandItem>
    </CommandGroup>
  );
}

/** No window: the header link and the ⌘K entries. */
export const desktopAppPanel = definePanel({
  id: 'desktop-app',
  title: 'Mac app',
  icon: LaptopIcon,
  commands: DesktopAppCommands,
  places: { header: GetTheApp },
});
