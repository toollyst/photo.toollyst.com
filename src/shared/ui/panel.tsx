import { cn } from '@/src/shared/lib/utils';

/**
 * `relative` makes the scroller the box of what is absolutely placed inside
 * (sr-only text, badges); otherwise those escape it and stretch the page.
 */
export const scrollAreaClass =
  'relative scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent overflow-y-auto';

type PanelProps = {
  title: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
  'aria-label'?: string;
};

/** A dockable window: a small header, a scrolling body and an optional pinned footer. */
export function Panel({
  title,
  meta,
  actions,
  footer,
  className,
  bodyClassName,
  style,
  children,
  'aria-label': ariaLabel,
}: PanelProps) {
  return (
    <section
      aria-label={ariaLabel ?? (typeof title === 'string' ? title : undefined)}
      className={cn('flex min-h-0 flex-col bg-sidebar', className)}
      style={style}
    >
      <header className="flex h-10 shrink-0 items-center gap-2 pr-2 pl-4">
        <h2 className="shrink-0 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
          {title}
        </h2>
        {meta}
        <div className="ml-auto flex items-center gap-1">{actions}</div>
      </header>
      <div
        className={cn(
          // Column so an empty state can fill the body and sit in its center.
          'flex min-h-0 flex-1 flex-col px-2 pb-2',
          scrollAreaClass,
          bodyClassName,
        )}
      >
        {children}
      </div>
      {footer}
    </section>
  );
}
