// The web distribution: what this product ships on the web, composed once at
// start: the site's page (the studio around it in test builds only), the
// browser's platform, and ads
// (Kakao AdFit, waiting for their place) and analytics (Google Analytics),
// which are the web's; the desktop distribution has neither. Knows no router: the app hands in
// Next's link, image and script loader (`startWebDistribution`).

export { GoogleAnalytics } from './analytics/google-analytics';
export type { ScriptProps } from './host';
export { WebProviders } from './providers';
export { startWebDistribution, type WebRouter } from './start';
export { Workspace } from './workspace';
