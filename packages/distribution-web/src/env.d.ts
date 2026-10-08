// Build-time switches (NEXT_PUBLIC_ADS_ENABLED, NEXT_PUBLIC_ANALYTICS_ENABLED,
// NEXT_PUBLIC_E2E, NEXT_PUBLIC_ASSETS_URL, NODE_ENV). The app's bundler inlines them; nothing reads the process at run time.
declare const process: { env: Record<string, string | undefined> };
