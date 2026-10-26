// What the web's shipped pages say: the site's texts and the web
// distribution's, nothing of the editor or the engine. The /ko pages of the
// site register this alone; only the studio (test builds) registers the whole
// set (index.ts). test-locale fails when the site says a text not here.

import { distributionWeb } from './distribution-web';
import type { Messages } from './messages';
import { site } from './site';

export const koSite: Messages = { ...site, ...distributionWeb };
