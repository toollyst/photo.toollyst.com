import { type AdZone, adsConfig } from '@/src/shared/config/ads';
import { cn } from '@/src/shared/lib/utils';
import { AdfitUnit } from '@/src/shared/ui/adfit-unit';

/** Matches the AdFit unit (320×100). The size is fixed so the layout never shifts. */
const SIZE = 'h-[100px] w-[320px]';

export const isAdSlotVisible = () =>
  adsConfig.enabled || adsConfig.showPlaceholders;

export function AdSlot({
  zone,
  className,
}: {
  zone: AdZone;
  className?: string;
}) {
  if (!isAdSlotVisible()) return null;
  if (adsConfig.enabled) {
    return (
      <aside
        aria-label="Advertisement"
        data-ad-zone={zone}
        className={cn(
          'mx-auto max-w-full shrink-0 overflow-hidden',
          SIZE,
          className,
        )}
      >
        <AdfitUnit />
      </aside>
    );
  }
  return (
    <aside
      aria-label="Advertisement"
      data-ad-zone={zone}
      className={cn(
        'relative mx-auto flex max-w-full shrink-0 items-center justify-center rounded-xl border border-dashed bg-background',
        SIZE,
        className,
      )}
    >
      <span className="absolute top-1.5 left-2.5 text-[10px] tracking-wider text-muted-foreground uppercase">
        Advertisement
      </span>
      <span className="font-mono text-[11px] text-muted-foreground">
        ad slot · {zone}
      </span>
    </aside>
  );
}
