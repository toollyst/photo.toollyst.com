// Build-time switches (NEXT_PUBLIC_ASSETS_URL, NEXT_PUBLIC_APP_VERSION). The app's bundler inlines
// them; nothing reads the process at run time.
declare const process: { env: Record<string, string | undefined> };
