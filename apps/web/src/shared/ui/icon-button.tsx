'use client';

import { Button } from '@photo/ui/components/button';
import { Kbd } from '@photo/ui/components/kbd';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@photo/ui/components/tooltip';
import { cn } from '@/src/shared/lib/utils';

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
