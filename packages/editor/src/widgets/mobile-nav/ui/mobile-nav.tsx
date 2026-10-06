'use client';

import { useLayoutStore } from '../../../features/workspace-layout';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { mobileTabs } from '../../../shared/panels';

/** Bottom tabs below the `lg` breakpoint, one view at a time: a tab for each panel that asks for one. */
export function MobileNav({ className }: { className?: string }) {
  const view = useLayoutStore((s) => s.mobileView);
  const setMobileView = useLayoutStore((s) => s.setMobileView);
  const t = useT();

  return (
    <nav
      aria-label={t('Sections')}
      className={cn(
        'grid shrink-0 auto-cols-fr grid-flow-col border-t bg-sidebar pb-[env(safe-area-inset-bottom)]',
        className,
      )}
    >
      {mobileTabs().map(({ id, title, icon: Icon }) => (
        <button
          key={id}
          type="button"
          data-tour={`nav-${id}`}
          aria-current={view === id ? 'page' : undefined}
          onClick={() => setMobileView(id)}
          className="grid h-14 content-center justify-items-center gap-1 text-[11px] font-medium text-muted-foreground aria-[current=page]:text-brand"
        >
          <Icon className="size-5" />
          {t(title)}
        </button>
      ))}
    </nav>
  );
}
