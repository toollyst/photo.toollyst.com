'use client';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { cn } from '@photo/ui/lib/utils';
import { CircleHelpIcon } from 'lucide-react';

type HelpTipProps = {
  label: string;
  children: React.ReactNode;
  className?: string;
};

/**
 * A `?` icon that explains something on hover or click, so the UI can stay
 * quiet. For a finger it is 44 px to press, by an invisible ring around the
 * 20 px icon, so its neighbours stay where they are.
 */
export function HelpTip({ label, children, className }: HelpTipProps) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        aria-label={label}
        className={cn(
          'relative inline-grid size-5 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:text-brand focus-visible:text-brand focus-visible:ring-2 focus-visible:ring-ring/40 pointer-coarse:after:absolute pointer-coarse:after:-inset-3',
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
