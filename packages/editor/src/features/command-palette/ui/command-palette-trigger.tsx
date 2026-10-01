'use client';

import { Kbd } from '@photo/ui/components/kbd';
import { SearchIcon } from 'lucide-react';
import { cn } from '../../../shared/lib/utils';
import { IconButton } from '../../../shared/ui/icon-button';

import { useCommandPaletteStore } from '../model/store';

/** A search field look-alike on desktop, an icon on phones. */
export function CommandPaletteTrigger({ className }: { className?: string }) {
  const setOpen = useCommandPaletteStore((s) => s.setOpen);
  return (
    <>
      <button
        type="button"
        data-tour="search"
        onClick={() => setOpen(true)}
        className={cn(
          'hidden h-8 w-full max-w-md items-center gap-2 rounded-full border bg-background px-3 text-left text-sm text-muted-foreground transition-colors hover:border-brand/40 lg:flex',
          className,
        )}
      >
        <SearchIcon className="size-4" />
        <span className="flex-1 truncate">Search tools and commands</span>
        <Kbd>⌘K</Kbd>
      </button>
      <IconButton
        className="lg:hidden"
        label="Search tools and commands"
        data-tour="search"
        icon={<SearchIcon />}
        onClick={() => setOpen(true)}
      />
    </>
  );
}
