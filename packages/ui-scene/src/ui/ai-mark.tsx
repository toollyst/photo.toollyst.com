import { cn } from '@photo/ui/lib/utils';

/**
 * The AI's mark: four dots in its colours, two by two. On the "Start with
 * AI" button, on what an AI made and as the studio's logo. `dot` is each
 * dot's size in px. The colours are the design tokens `--mark-1`…`--mark-4`.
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
      {[1, 2, 3, 4].map((n) => (
        <span
          key={n}
          className="rounded-full"
          style={{ width: dot, height: dot, background: `var(--mark-${n})` }}
        />
      ))}
    </span>
  );
}
