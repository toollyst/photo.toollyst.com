import type { Translate } from '@photo/editor/i18n';
import { Button, buttonVariants } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { LaptopIcon } from 'lucide-react';

import { siteConfig } from '../config/site';

/**
 * The downloads, one for each system with a release, or that they are
 * coming when there is none yet (the bar's small one says only that).
 */
export function Download({
  t,
  size,
  variant,
}: {
  t: Translate;
  size?: 'sm' | 'lg';
  variant?: 'outline';
}) {
  const { mac, windows } = siteConfig.desktopDownload;
  const big = size === 'lg' && 'h-11 rounded-full px-5 text-[15px]';
  const releases = [
    [mac, t('Download for Mac')],
    [windows, t('Download for Windows')],
  ] as const;
  if (!mac && !windows)
    return (
      <Button
        disabled
        size={size}
        variant={variant}
        className={cn(big || undefined)}
      >
        <LaptopIcon data-icon="inline-start" />
        {size === 'sm'
          ? t('Coming soon')
          : t('Coming soon for Mac and Windows')}
      </Button>
    );
  return releases.map(([url, name]) =>
    url ? (
      <a
        key={name}
        href={url}
        className={cn(buttonVariants({ size, variant }), big)}
      >
        <LaptopIcon data-icon="inline-start" />
        {name}
      </a>
    ) : null,
  );
}
