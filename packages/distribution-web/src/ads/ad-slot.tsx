import { useT } from '@photo/editor';
import { cn } from '@photo/ui/lib/utils';
import { AdfitUnit } from './adfit-unit';
import { type AdZone, adsConfig } from './config';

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
  const t = useT();
  if (!isAdSlotVisible()) return null;
  return (
    <aside
      aria-label={t('Advertisement')}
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
