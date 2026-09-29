import { type AdZone, adsConfig } from '@/src/shared/config/ads';
import { cn } from '@/src/shared/lib/utils';
import { AdfitUnit } from '@/src/shared/ui/adfit-unit';

/** Matches the AdFit unit (320×100). The size is fixed so the layout never shifts. */
const SIZE = 'h-[100px] w-[320px]';

export const isAdSlotVisible = () => adsConfig.enabled;

export function AdSlot({
  zone,
  className,
}: {
  zone: AdZone;
  className?: string;
}) {
  if (!isAdSlotVisible()) return null;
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
