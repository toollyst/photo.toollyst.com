'use client';

import { cn } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { IconButton } from '@photo/ui-fields';
import type { ComponentProps, ReactNode } from 'react';

/** Glass over the photo: the dots show through, softly. */
export const GLASS =
  'bg-glass shadow-lg ring-1 ring-border backdrop-blur-[18px] backdrop-saturate-[1.3]';

/** A row of controls on glass: a bar beside the selection, the dock. */
export function GlassBar({
  label,
  className,
  children,
  ...props
}: Omit<ComponentProps<'div'>, 'role' | 'aria-label'> & {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      {...props}
      role="toolbar"
      aria-label={label}
      className={cn(
        GLASS,
        'flex items-center gap-0.5 rounded-[14px] p-[5px] text-foreground',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A thin line between groups of a bar. */
export const BarSeparator = () => (
  <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border" />
);

/**
 * An icon tile of a bar, its name and key in a tooltip. `pressed` marks the
 * one in use by its background and color only, so nothing moves.
 */
export function BarTile({
  pressed,
  className,
  ...props
}: Omit<ComponentProps<typeof IconButton>, 'aria-pressed'> & {
  pressed?: boolean;
}) {
  return (
    <IconButton
      aria-pressed={pressed}
      className={cn(
        'size-[34px] rounded-[10px] text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

/** A tile with words: a chip of the photo's bar, Outline, Done. */
export function BarChip({
  pressed,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, 'aria-pressed'> & {
  pressed?: boolean;
}) {
  return (
    <Button
      variant="ghost"
      aria-pressed={pressed}
      className={cn(
        'h-[34px] gap-1.5 rounded-[10px] px-2.5 text-[13px] whitespace-nowrap text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

/**
 * A round color to pick: `paint` is any CSS background (a color or a
 * gradient) and is the photo's own data, not a style. The picked one has a
 * ring outside it, so nothing moves.
 */
export function Swatch({
  paint,
  label,
  selected,
  onClick,
}: {
  paint: string;
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={selected}
      title={label}
      onClick={onClick}
      style={{ background: paint }}
      className={cn(
        'mx-[3px] size-[22px] shrink-0 rounded-full outline-none ring-1 ring-foreground/15 ring-inset transition-shadow focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
        selected &&
          'ring-0 shadow-[0_0_0_2px_var(--card),0_0_0_3.5px_var(--brand)]',
      )}
    />
  );
}
