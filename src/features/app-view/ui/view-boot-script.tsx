import { viewBootScript } from '../model/document';

/** Applies the saved view before the first paint. Render it before the header. */
export function ViewBootScript() {
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed inline script with no user input.
      dangerouslySetInnerHTML={{ __html: viewBootScript }}
      suppressHydrationWarning
    />
  );
}
