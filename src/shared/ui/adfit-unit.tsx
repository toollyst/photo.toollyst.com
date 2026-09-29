'use client';

import Script from 'next/script';
import { useEffect, useRef } from 'react';

import { adfitConfig } from '@/src/shared/config/ads';

declare global {
  interface Window {
    adfit?: {
      render: (element: HTMLElement) => void;
      destroy: (element: HTMLElement) => void;
    };
  }
}

/**
 * One Kakao AdFit banner. The SDK fills every `ins.kakao_ad_area` on the page
 * when it first loads; a unit that mounts after that (client navigation, the
 * canvas slot appearing) registers itself. Rendering a unit twice makes the
 * SDK request a new ad, so only already-loaded SDKs are asked to render.
 */
export function AdfitUnit() {
  const ref = useRef<HTMLModElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    window.adfit?.render(element);
    return () => window.adfit?.destroy(element);
  }, []);

  return (
    <>
      <ins
        ref={ref}
        className="kakao_ad_area"
        style={{ display: 'none' }}
        data-ad-unit={adfitConfig.unit}
        data-ad-width={adfitConfig.width}
        data-ad-height={adfitConfig.height}
      />
      <Script src={adfitConfig.scriptSrc} strategy="lazyOnload" />
    </>
  );
}
