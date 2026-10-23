'use client';

import { cn, useT } from '@photo/editor';
import { IconButton } from '@photo/ui-fields';
import { XIcon } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  useEffect,
  useEffectEvent,
  useRef,
} from 'react';

import { GLASS } from './glass';

/**
 * A sheet floating over the editor, not over a dimmed page: the photo stays
 * in view and in reach, so a tile can be dragged onto it. Escape or × closes
 * it; it takes the focus when it opens and gives it back when it closes.
 */
export function FloatingSheet({
  title,
  open,
  onClose,
  className,
  style,
  ref: outer,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  className?: string;
  /** Where it is, when that is measured (`className` for the rest). */
  style?: CSSProperties;
  ref?: Ref<HTMLElement | null>;
  children: ReactNode;
}) {
  const t = useT();
  const ref = useRef<HTMLElement | null>(null);
  // Its own (for the focus), and the one it is given (to measure it).
  const setRef = (node: HTMLElement | null) => {
    ref.current = node;
    if (typeof outer === 'function') outer(node);
    else if (outer) outer.current = node;
  };
  const close = useEffectEvent(onClose);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      // A popup opened from it (a font search, a menu) closes on its own:
      // it says so, or the key is pressed in it (it floats outside).
      const inPopup =
        event.target instanceof Element &&
        !ref.current?.contains(event.target) &&
        !!event.target.closest(
          '[role="dialog"], [role="menu"], [role="listbox"]',
        );
      if (event.key === 'Escape' && !event.defaultPrevented && !inPopup) {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      before?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <section
      ref={setRef}
      tabIndex={-1}
      role="dialog"
      aria-label={title}
      style={style}
      className={cn(
        GLASS,
        'absolute left-1/2 z-30 flex max-w-[calc(100%-32px)] -translate-x-1/2 flex-col gap-3 rounded-2xl p-4 text-foreground outline-none',
        'animate-in fade-in-0 zoom-in-95 duration-150 motion-reduce:animate-none',
        className,
      )}
    >
      <header className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-medium whitespace-nowrap">
          {title}
        </h2>
        <IconButton
          label={t('Close')}
          shortcut="Esc"
          onClick={onClose}
          icon={<XIcon className="size-4" />}
          className="size-8 rounded-[10px]"
        />
      </header>
      {children}
    </section>
  );
}
