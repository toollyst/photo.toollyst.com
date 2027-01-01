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
import { Button } from '@photo/ui/components/button';
import { Switch } from '@photo/ui/components/switch';
import { toast } from '@photo/ui/components/toast';
import { useEffect, useState } from 'react';

import { loadWorks, useWorksStore, worksKept } from '../../../entities/work';
import {
  answersKeptSize,
  canWriteBeside,
  clearHistories,
  historiesSize,
  turnRecent,
  useBesideStore,
  writeBeside,
} from '../../../features/works';
import { hostWords } from '../../../shared/host';
import { useT } from '../../../shared/i18n';
import { formatBytes } from '../../../shared/lib/format';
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

/** Writing what is said of photos beside their files, for other programs. */
function BesidePhotos() {
  const t = useT();
  const { on, left, failed } = useBesideStore();
  if (!canWriteBeside()) return null;
  return (
    <SettingsRow className="py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <label htmlFor="settings-beside" className="whitespace-nowrap">
          {t('Write .xmp files beside my photos')}
        </label>
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Stars, labels, words, keywords, time and place, for other programs to read. Your photos themselves are never changed, nor what others wrote there.',
          )}
        </p>
        {on && (left || failed) ? (
          <p
            role="status"
            className="m-0 text-xs tabular-nums [overflow-wrap:anywhere]"
          >
            {left
              ? t('{count} still to write', { count: left })
              : failed === 1
                ? t('1 couldn’t be written.')
                : t('{count} couldn’t be written.', { count: failed })}
          </p>
        ) : null}
      </div>
      <Switch id="settings-beside" checked={on} onCheckedChange={writeBeside} />
    </SettingsRow>
  );
}

/** What of it is what the device's models answered: how much, once the files have said, and only when there is any. */
function KeptAnswers() {
  const t = useT();
  // Asked again as one is saved or forgotten.
  const works = useWorksStore((s) => s.works);
  const [size, setSize] = useState(0);
  useEffect(() => {
    if (!works) return;
    let isOpen = true;
    void answersKeptSize().then((bytes) => {
      if (isOpen) setSize(bytes);
    });
    return () => {
      isOpen = false;
    };
  }, [works]);
  if (!size) return null;
  return (
    <SettingsRow className="py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="whitespace-nowrap">{t('Results of the models')}</span>
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Kept with each work, so it opens again just as you left it. They go when the work goes.',
          )}
        </p>
      </div>
      <span className="text-muted-foreground tabular-nums whitespace-nowrap">
        {formatBytes(size)}
      </span>
    </SettingsRow>
  );
}

/** What the works' histories take, and letting go of all of them: it can't be undone, so it asks first. */
function KeptHistories() {
  const t = useT();
  const works = useWorksStore((s) => s.works);
  const [size, setSize] = useState(0);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!works) return;
    let isOpen = true;
    void historiesSize().then((bytes) => {
      if (isOpen) setSize(bytes);
    });
    return () => {
      isOpen = false;
    };
  }, [works]);
  if (!size) return null;
  const clear = () =>
    clearHistories().catch(() =>
      toast.add({
        type: 'error',
        title: t('Couldn’t clear every history'),
        description: t('Try again.'),
      }),
    );
  return (
    <SettingsRow className="py-2">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="whitespace-nowrap">
          {t('History')}
          <span className="text-faint tabular-nums">
            {' · '}
            {formatBytes(size)}
          </span>
        </span>
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'What you did to each photo, so you can undo it whenever you open it again.',
          )}
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={() => setAsking(true)}>
        {t('Clear…')}
      </Button>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Clear the history of all your work?')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'Every photo stays as it is, with its layers and snapshots. What you did before now can’t be undone any more.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setAsking(false);
                void clear();
              }}
            >
              {t('Clear')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsRow>
  );
}

/** Your work: keeping it in Recent, and what it takes beside the settings. */
export function WorkPane() {
  return (
    <div className="flex flex-col gap-1.5">
      <KeepWork />
      <KeptAnswers />
      <KeptHistories />
      <BesidePhotos />
    </div>
  );
}
