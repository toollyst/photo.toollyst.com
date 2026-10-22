'use client';

import { cn } from '@photo/ui/lib/utils';
import { MinusIcon, PlusIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';

/**
 * What a sample was asked for, folded on phones and tablets under its name
 * (`label`), open on wider pages. Its words are in the page's HTML either way.
 */
export function RequestFold({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const Icon = open ? MinusIcon : PlusIcon;
  return (
    <div className="grid min-w-0 max-lg:border-y">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-12 items-center gap-3 text-left text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40 lg:hidden"
      >
        <span className="flex-1 whitespace-nowrap">{label}</span>
        <Icon aria-hidden className="size-4 text-muted-foreground" />
      </button>
      <div className={cn('min-w-0 max-lg:pb-4', !open && 'max-lg:hidden')}>
        {children}
      </div>
    </div>
  );
}
