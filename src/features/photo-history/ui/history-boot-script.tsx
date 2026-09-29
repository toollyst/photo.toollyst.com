import { historyBootScript } from '../model/hint';

/** Shows last visit's history state from the first paint. Render it before the header. */
export function HistoryBootScript() {
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed inline script with no user input.
      dangerouslySetInnerHTML={{ __html: historyBootScript }}
      suppressHydrationWarning
    />
  );
}
