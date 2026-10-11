'use client';

import { Kbd } from '@photo/ui/components/kbd';

import { useT } from '../../../shared/i18n';
import { SettingsGroup } from '../../../shared/settings';
import { keyGroups } from '../model/sections';

/** Keys: every key the studio answers, by kind. */
export function KeysPane() {
  const t = useT();
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-x-7 gap-y-5">
      {keyGroups().map((group) => (
        <SettingsGroup key={group.name} title={t(group.name)}>
          <dl className="m-0 flex flex-col">
            {group.keys.map((row) => (
              <div
                key={row.what}
                className="flex h-[30px] items-center gap-2.5"
              >
                <dt className="flex-1 whitespace-nowrap text-muted-foreground">
                  {t(row.what)}
                </dt>
                <dd className="m-0">
                  <Kbd className="font-mono">{row.key}</Kbd>
                </dd>
              </div>
            ))}
          </dl>
        </SettingsGroup>
      ))}
    </div>
  );
}
