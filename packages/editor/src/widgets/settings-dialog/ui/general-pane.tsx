'use client';

import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';

import { hostLocales } from '../../../shared/host';
import {
  isLocale,
  LOCALE_NAMES,
  localePath,
  splitLocalePath,
  useLocale,
  useT,
} from '../../../shared/i18n';
import {
  SettingsGroup,
  SettingsNote,
  SettingsRow,
} from '../../../shared/settings';

/**
 * The web's General: the language. Another language is another page (its
 * own address and `<html lang>`), so picking one loads this page in it.
 */
export function GeneralPane() {
  const t = useT();
  const locale = useLocale();
  return (
    <SettingsGroup title={t('Language')}>
      <SettingsRow>
        <label htmlFor="settings-language" className="flex-1 whitespace-nowrap">
          {t('Language')}
        </label>
        <NativeSelect
          id="settings-language"
          size="sm"
          value={locale}
          onChange={(event) => {
            const next = event.target.value;
            if (!isLocale(next) || next === locale) return;
            const { path } = splitLocalePath(window.location.pathname);
            window.location.assign(
              localePath(next, path) + window.location.search,
            );
          }}
        >
          {hostLocales().map((each) => (
            <NativeSelectOption key={each} value={each} lang={each}>
              {LOCALE_NAMES[each]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </SettingsRow>
      <SettingsNote>{t('The page opens again in that language.')}</SettingsNote>
    </SettingsGroup>
  );
}
