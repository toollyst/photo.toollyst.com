'use client';

import { cn } from '@/src/shared/lib/utils';
import { Button } from '@/src/shared/ui/shadcn/button';
import { Kbd } from '@/src/shared/ui/shadcn/kbd';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/src/shared/ui/shadcn/tooltip';

type IconButtonProps = Omit<
  React.ComponentProps<typeof Button>,
  'aria-label' | 'children'
> & {
  /** Accessible name, also shown as the tooltip. */
  label: string;
  shortcut?: string;
  icon: React.ReactNode;
};

/** An icon-only button with a tooltip. Uses the shadcn Button as is. */
export function IconButton({
  label,
  shortcut,
  icon,
  variant = 'ghost',
  size = 'icon-sm',
  className,
  ...props
}: IconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant={variant}
            size={size}
            aria-label={label}
            className={cn('text-muted-foreground', className)}
            {...props}
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut ? <Kbd>{shortcut}</Kbd> : null}
      </TooltipContent>
    </Tooltip>
  );
}
