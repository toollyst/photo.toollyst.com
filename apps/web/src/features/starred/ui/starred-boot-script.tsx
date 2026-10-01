import { listedTools } from '@photo/engine-tools';

import { starredBootScript, starredToolsCss } from '../model/document';

const css = starredToolsCss(listedTools.map((tool) => tool.id));

/** Shows the starred tools from the first paint. Render it before the Tools window. */
export function StarredBootScript() {
  return (
    <>
      <script
        // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed inline script with no user input.
        dangerouslySetInnerHTML={{ __html: starredBootScript }}
        suppressHydrationWarning
      />
      <style
        // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed CSS built from the tool catalog.
        dangerouslySetInnerHTML={{ __html: css }}
      />
    </>
  );
}
