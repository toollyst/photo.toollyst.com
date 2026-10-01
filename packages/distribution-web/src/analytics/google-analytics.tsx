import { Script } from '../host';
import { analyticsConfig } from './config';

export function GoogleAnalytics() {
  if (!analyticsConfig.enabled) return null;
  const id = analyticsConfig.measurementId;
  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${id}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');`}
      </Script>
    </>
  );
}
