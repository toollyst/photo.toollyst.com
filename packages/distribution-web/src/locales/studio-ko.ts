import { registerLocale } from '@photo/editor/i18n';
import { ko } from '@photo/locale-ko';

// Korean for test builds, which put the studio around every page: the whole
// set, the editor's and the engine's texts with the site's. Swapped in for
// `./ko` by apps/web's next.config.ts; no other build has these texts.
registerLocale('ko', ko);
