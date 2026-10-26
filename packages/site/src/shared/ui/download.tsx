import type { Translate } from '@photo/editor/i18n';
import { Button, buttonVariants } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { LaptopIcon } from 'lucide-react';

import { siteConfig } from '../config/site';

/**
 * The downloads, one for each system with a release, or that they are
 * coming when there is none yet (the bar's small one says only that). A
 * page dresses them in its own look with `className`.
 */
export function Download({
  t,
  size,
  variant,
  className,
}: {
  t: Translate;
  size?: 'sm' | 'lg';
  variant?: 'outline';
  className?: string;
}) {
  const { mac, windows } = siteConfig.desktopDownload;
  const big =
    size === 'lg' && 'h-11 rounded-full px-5 text-(length:--pop-type-sm)';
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
        className={cn(big || undefined, className)}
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
        className={cn(buttonVariants({ size, variant }), big, className)}
      >
        <LaptopIcon data-icon="inline-start" />
        {name}
      </a>
    ) : null,
  );
}
