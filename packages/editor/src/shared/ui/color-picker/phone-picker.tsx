'use client';

import { Button } from '@photo/ui/components/button';
import { type ReactNode, useEffect, useEffectEvent, useRef } from 'react';

import { useT } from '../../i18n';

/**
 * The picker on a phone: at the bottom, over the sheet it was opened from,
 * so the photo it colors stays in view. Escape and Done close it.
 */
export function PhonePicker({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const ref = useRef<HTMLElement>(null);
  const close = useEffectEvent(onClose);
  useEffect(() => {
    const before = document.activeElement;
    ref.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);
  return (
    <section
      ref={ref}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      className="fixed inset-x-0 bottom-0 z-50 flex max-h-[60svh] touch-manipulation flex-col rounded-t-3xl border-t bg-popover font-studio text-popover-foreground shadow-float outline-none animate-in slide-in-from-bottom-8 duration-150 motion-reduce:animate-none"
    >
      <header className="flex items-center gap-2 px-4 pt-2">
        <h2 className="m-0 flex-1 text-sm font-medium whitespace-nowrap">
          {title}
        </h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={onClose}
          className="-mr-2 h-11 px-3"
        >
          {t('Done')}
        </Button>
      </header>
      <div className="-mt-1 min-h-0 overflow-y-auto px-4 pt-2 pb-[max(16px,env(safe-area-inset-bottom))] scrollbar-none">
        {children}
      </div>
    </section>
  );
}
