'use client';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@photo/ui/components/alert-dialog';
import { Switch } from '@photo/ui/components/switch';
import { useEffect, useState } from 'react';

import { loadWorks, useWorksStore, worksKept } from '../../../entities/work';
import { turnRecent } from '../../../features/works';
import { hostWords } from '../../../shared/host';
import { useT } from '../../../shared/i18n';
import { SettingsRow } from '../../../shared/settings';

/** Keeping works in Recent: turning it off forgets them, so it asks first. */
function KeepWork() {
  const t = useT();
  const works = useWorksStore((s) => s.works);
  // Read after mount: the static HTML never depends on the device.
  const [kept, setKept] = useState<boolean | null>(null);
  // How many works it would forget, while it asks (kept as it closes).
  const [asking, setAsking] = useState<number | null>(null);
  useEffect(() => {
    setKept(worksKept());
    if (!useWorksStore.getState().works) void loadWorks().catch(() => {});
  }, []);
  const count = works?.length ?? 0;
  const turn = (on: boolean) => {
    setKept(on);
    void turnRecent(on).then((done) => {
      if (!done) setKept(worksKept());
    });
  };
  return (
    <SettingsRow className="py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <label htmlFor="settings-keep-work" className="whitespace-nowrap">
          {t('Keep my work in Recent')}
          {kept && count > 0 ? (
            <span className="text-faint">
              {' · '}
              {count === 1
                ? t('1 work')
                : t('{count} works', { count: String(count) })}
            </span>
          ) : null}
        </label>
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Layers and a small picture, on {device}. Never a copy of your photo: it opens from where it is.',
            { device: t(hostWords().device) },
          )}
        </p>
      </div>
      <Switch
        id="settings-keep-work"
        checked={kept ?? false}
        disabled={kept === null}
        onCheckedChange={(on) => {
          if (!on && count > 0) setAsking(count);
          else turn(on);
        }}
      />
      <AlertDialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Stop keeping your work?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {asking === 1
                ? t(
                    'The 1 work in Recent goes from {device}. Your photos stay where they are.',
                    { device: t(hostWords().device) },
                  )
                : t(
                    'The {count} works in Recent go from {device}. Your photos stay where they are.',
                    { count: String(asking), device: t(hostWords().device) },
                  )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setAsking(null);
                turn(false);
              }}
            >
              {t('Stop keeping')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsRow>
  );
}

/** Your work: keeping it in Recent. */
export function WorkPane() {
  return <KeepWork />;
}
