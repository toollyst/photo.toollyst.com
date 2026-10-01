'use client';

import { cn } from '../../../shared/lib/utils';

type SplitterProps = {
  /** `vertical` sits between columns, `horizontal` between stacked panels. */
  orientation: 'vertical' | 'horizontal';
  label: string;
  /** Called with the pointer movement in px since the last call. */
  onResize: (delta: number) => void;
  className?: string;
};

const KEYBOARD_STEP = 24;

export function Splitter({
  orientation,
  label,
  onResize,
  className,
}: SplitterProps) {
  const vertical = orientation === 'vertical';

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    let last = vertical ? event.clientX : event.clientY;
    const move = (e: PointerEvent) => {
      const next = vertical ? e.clientX : e.clientY;
      onResize(next - last);
      last = next;
    };
    const stop = () => {
      target.removeEventListener('pointermove', move);
      target.removeAttribute('data-dragging');
    };
    target.setAttribute('data-dragging', '');
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', stop, { once: true });
    target.addEventListener('pointercancel', stop, { once: true });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const back = vertical ? 'ArrowLeft' : 'ArrowUp';
    const forward = vertical ? 'ArrowRight' : 'ArrowDown';
    if (event.key !== back && event.key !== forward) return;
    event.preventDefault();
    onResize(event.key === back ? -KEYBOARD_STEP : KEYBOARD_STEP);
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: an <hr> cannot take focus or pointer drags.
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={0}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className={cn(
        'group/splitter relative z-10 shrink-0 touch-none outline-none',
        vertical
          ? '-mx-[3px] w-[7px] cursor-col-resize'
          : '-my-[3px] h-[7px] cursor-row-resize',
        className,
      )}
    >
      <span
        className={cn(
          'absolute bg-border transition-colors group-hover/splitter:bg-brand group-focus-visible/splitter:bg-brand group-data-dragging/splitter:bg-brand',
          vertical ? 'inset-y-0 left-[3px] w-px' : 'inset-x-0 top-[3px] h-px',
        )}
      />
    </div>
  );
}
