// The web distribution: what this product ships on the web, composed once at
// start: the workspace with its panels, the browser's platform, and ads
// (Kakao AdFit) and analytics (Google Analytics), which are the web's;
// the desktop distribution has neither. Knows no router: the app hands in
// Next's link, image and script loader (`startWebDistribution`).

export { GoogleAnalytics } from './analytics/google-analytics';
export type { ScriptProps } from './host';
export { WebProviders } from './providers';
export { startWebDistribution, type WebRouter } from './start';
export { Workspace } from './workspace';
