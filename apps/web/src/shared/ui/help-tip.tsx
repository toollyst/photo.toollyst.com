'use client';

import { CircleHelpIcon } from 'lucide-react';

import { cn } from '@/src/shared/lib/utils';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/src/shared/ui/shadcn/popover';

type HelpTipProps = {
  label: string;
  children: React.ReactNode;
  className?: string;
};

/** A `?` icon that explains something on hover or click, so the UI can stay quiet. */
export function HelpTip({ label, children, className }: HelpTipProps) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        aria-label={label}
        className={cn(
          'inline-grid size-5 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:text-brand focus-visible:text-brand focus-visible:ring-2 focus-visible:ring-ring/40',
          className,
        )}
      >
        <CircleHelpIcon className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="start"
        className="w-64 gap-2 rounded-2xl p-3 text-xs leading-relaxed"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
