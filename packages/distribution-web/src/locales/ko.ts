import { registerLocale } from '@photo/editor/i18n';
import { koSite } from '@photo/locale-ko/site';

// Korean, for the pages under /ko. Imported only there (by their layout and
// their client providers), so no other page carries these texts. The web
// ships the site only, so only the site's texts: the editor's and the
// engine's are the studio's (`./studio-ko`, swapped in for test builds by
// apps/web's next.config.ts, like `./studio-workspace`).
registerLocale('ko', koSite);
