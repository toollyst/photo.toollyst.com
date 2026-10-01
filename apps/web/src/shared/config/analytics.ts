/**
 * Google Analytics 4. Only production builds report, so development and the
 * E2E build (`NEXT_PUBLIC_ANALYTICS_ENABLED=false`) never send page views.
 * Page views on client navigation come from GA4 enhanced measurement.
 */
export const analyticsConfig = {
  measurementId: 'G-J20PMS271Z',
  enabled:
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PUBLIC_ANALYTICS_ENABLED !== 'false',
} as const;
