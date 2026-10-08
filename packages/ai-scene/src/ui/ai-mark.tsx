import { cn } from '@photo/ui/lib/utils';

import { MARK } from '../palette';

/**
 * The AI's mark: four dots in its colours, two by two. On the "Start with
 * AI" button and on what an AI made. `dot` is each dot's size in px.
 */
export function AiMark({
  dot = 5,
  className,
}: {
  dot?: number;
  className?: string;
}) {
  const gap = Math.round(dot * 0.6);
  return (
    <span
      aria-hidden
      className={cn('grid shrink-0', className)}
      style={{ gridTemplateColumns: `repeat(2, ${dot}px)`, gap }}
    >
      {MARK.map((color) => (
        <span
          key={color}
          className="rounded-full"
          style={{ width: dot, height: dot, background: color }}
        />
      ))}
    </span>
  );
}
