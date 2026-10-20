import type { Translate } from '@photo/editor/i18n';
import { Button, buttonVariants } from '@photo/ui/components/button';
import { cn } from '@photo/ui/lib/utils';
import { LaptopIcon } from 'lucide-react';

import { siteConfig } from '../config/site';

/** The download, or that it is coming when there is no release yet. */
export function Download({
  t,
  size,
  variant,
}: {
  t: Translate;
  size?: 'sm' | 'lg';
  variant?: 'outline';
}) {
  const url = siteConfig.desktopDownload.mac;
  const big = size === 'lg' && 'h-11 rounded-full px-5 text-[15px]';
  return url ? (
    <a href={url} className={cn(buttonVariants({ size, variant }), big)}>
      <LaptopIcon data-icon="inline-start" />
      {t('Download for Mac')}
    </a>
  ) : (
    <Button
      disabled
      size={size}
      variant={variant}
      className={cn(big || undefined)}
    >
      <LaptopIcon data-icon="inline-start" />
      {t('Coming soon for Mac')}
    </Button>
  );
}
