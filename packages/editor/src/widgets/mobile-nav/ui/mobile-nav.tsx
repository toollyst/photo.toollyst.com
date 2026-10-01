'use client';

import {
  ImageIcon,
  ImagesIcon,
  LayoutGridIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';

import {
  type MobileView,
  useLayoutStore,
} from '../../../features/workspace-layout';
import { cn } from '../../../shared/lib/utils';

const ITEMS: { view: MobileView; label: string; icon: typeof ImageIcon }[] = [
  { view: 'photos', label: 'Photos', icon: ImagesIcon },
  { view: 'canvas', label: 'Canvas', icon: ImageIcon },
  { view: 'tools', label: 'Tools', icon: LayoutGridIcon },
  { view: 'settings', label: 'Properties', icon: SlidersHorizontalIcon },
];

/** Bottom tabs below the `lg` breakpoint, one view at a time. */
export function MobileNav({ className }: { className?: string }) {
  const view = useLayoutStore((s) => s.mobileView);
  const setMobileView = useLayoutStore((s) => s.setMobileView);

  return (
    <nav
      aria-label="Sections"
      className={cn(
        'grid shrink-0 grid-cols-4 border-t bg-sidebar pb-[env(safe-area-inset-bottom)]',
        className,
      )}
    >
      {ITEMS.map(({ view: id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          data-tour={`nav-${id}`}
          aria-current={view === id ? 'page' : undefined}
          onClick={() => setMobileView(id)}
          className="grid h-14 content-center justify-items-center gap-1 text-[11px] font-medium text-muted-foreground aria-[current=page]:text-brand"
        >
          <Icon className="size-5" />
          {label}
        </button>
      ))}
    </nav>
  );
}
