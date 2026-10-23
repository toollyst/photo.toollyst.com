'use client';

import { cn } from '@photo/editor';
import { Image } from '@photo/editor/host';
import { Spinner } from '@photo/ui/components/spinner';
import { ImageIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

/**
 * One card of Home's grid: the picture filling it, a badge in the corner
 * (samples), and its name and when, shown on hover or focus (always for a
 * finger, which has no hover). A long name never spills past the card: it
 * scrolls in it, with a thin scrollbar that says there is more. The whole
 * card is the button; while it opens, a spinner sits over it.
 */
export function HomeCard({
  picture,
  name,
  caption,
  label,
  badge,
  busy,
  className,
  ...props
}: {
  picture: string | null;
  name: string;
  caption: string;
  /** What a screen reader says for the card. */
  label: string;
  badge?: ReactNode;
  busy: boolean;
} & Omit<ComponentProps<'button'>, 'children'>) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-busy={busy}
      className={cn(
        'home-card group relative block size-full overflow-hidden rounded-xl bg-card text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
        className,
      )}
      {...props}
    >
      {picture ? (
        <Image src={picture} alt="" fill unoptimized className="object-cover" />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-faint">
          <ImageIcon aria-hidden className="size-6" />
        </span>
      )}
      {badge ? (
        <span className="absolute top-2.5 left-2.5 flex h-6 items-center gap-1.5 rounded-full bg-deep/60 pr-[9px] pl-[7px] text-2xs whitespace-nowrap text-foreground backdrop-blur-md">
          {badge}
        </span>
      ) : null}
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 flex max-h-full flex-col gap-0.5 overflow-y-auto bg-linear-to-t from-deep/85 to-transparent px-3.5 pt-9 pb-3 opacity-0 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100"
      >
        <span className="[overflow-wrap:anywhere]">{name}</span>
        <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {caption}
        </span>
      </span>
      {busy ? (
        <span className="absolute inset-0 grid place-items-center bg-deep/40">
          <Spinner className="size-5" />
        </span>
      ) : null}
    </button>
  );
}
