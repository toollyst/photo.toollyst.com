// The web distribution: what this product ships on the web, composed once at
// start. Ads (Kakao AdFit) and analytics (Google Analytics) are the web's;
// the desktop distribution has neither. Knows no router: the app hands in
// Next's link, image and script loader (`startWebDistribution`).

export { workspaceAds } from './ads';
export { GoogleAnalytics } from './analytics/google-analytics';
export type { ScriptProps } from './host';
export { WebProviders } from './providers';
export { startWebDistribution, type WebRouter } from './start';
