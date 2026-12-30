'use client';

import { cn, HELD_CLASS, useHeldName, type Without } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { IconButton } from '@photo/ui-fields';
import type {
  ComponentProps,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
} from 'react';

/** Glass over the photo: the dots show through, softly. */
export const GLASS =
  'bg-glass shadow-lg ring-1 ring-border backdrop-blur-[18px] backdrop-saturate-[1.3]';

/** A row of controls on glass: the dock, the view. */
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
        'flex items-center gap-0.5 rounded-xl p-[5px] text-foreground',
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * For a button that opens what Enter then closes: back on it, an Enter still
 * held down doesn't open it again.
 */
export const notHeld = (event: KeyboardEvent) => {
  if (event.repeat) event.preventDefault();
};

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
        'size-[34px] rounded-lg text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

/** A tile with words: a look, Outline. */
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
        'h-[34px] gap-1.5 rounded-lg px-2.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-(length:--text-ui) whitespace-nowrap text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground',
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
  without,
  name = label,
  onClick,
}: {
  paint: string;
  label: string;
  selected: boolean;
  /** It can be held down, to look at the photo without it, by its `name`. */
  without?: Without;
  name?: string;
  onClick: (event: MouseEvent) => void;
}) {
  const held = useHeldName(without, name);
  return (
    <button
      {...held}
      type="button"
      aria-label={label}
      aria-pressed={selected}
      title={label}
      onClick={onClick}
      style={{ background: paint }}
      className={cn(
        // 44 px of a finger's room round each.
        'relative mx-[3px] size-[22px] shrink-0 rounded-full pointer-coarse:mx-1.75 pointer-coarse:size-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5 outline-none ring-1 ring-foreground/15 ring-inset transition-shadow focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
        without && HELD_CLASS,
        selected &&
          'ring-0 shadow-[0_0_0_2px_var(--card),0_0_0_3.5px_var(--brand)]',
      )}
    />
  );
}
