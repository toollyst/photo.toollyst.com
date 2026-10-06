import { registerLocale } from '@photo/editor/i18n';
import { ko } from '@photo/locale-ko';

// Korean, for the pages under /ko. Imported only there (by their layout and
// their client providers), so no other page carries these texts.
registerLocale('ko', ko);
