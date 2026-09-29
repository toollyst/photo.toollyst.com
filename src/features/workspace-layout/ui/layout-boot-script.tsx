import { layoutBootScript } from '../model/document';

/** Applies the saved window sizes before the first paint. Render it before the columns. */
export function LayoutBootScript() {
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed inline script with no user input, like next-themes.
      dangerouslySetInnerHTML={{ __html: layoutBootScript }}
      suppressHydrationWarning
    />
  );
}
