'use client';

import { Button } from '@photo/ui/components/button';
import { ChevronRightIcon } from 'lucide-react';

import { useFeedbackStore } from '../../../features/send-feedback';
import { appConfig } from '../../../shared/config/app';
import { hostVersion, hostWords } from '../../../shared/host';
import { rich, useT } from '../../../shared/i18n';
import { closeSettings, SettingsNote } from '../../../shared/settings';

/** The app's mark: four white dots on violet, as its icon in any theme. */
const AppMark = () => (
  <span
    aria-hidden="true"
    className="grid size-16 shrink-0 grid-cols-2 gap-1.5 rounded-2xl bg-linear-to-br from-brand to-brand/45 p-[18px]"
  >
    {[0, 1, 2, 3].map((dot) => (
      <span key={dot} className="rounded-full bg-white" />
    ))}
  </span>
);

/** Whose notice Adobe's specification of gain maps asks for, in its own words in every language. */
const GAIN_MAP_NOTICE =
  'This product includes Gain Map technology under license by Adobe.';

/** The full text of a license, outside the app. */
const License = ({ name, href }: { name: string; href: string }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="rounded-sm underline underline-offset-2 hover:text-foreground"
  >
    {name}
  </a>
);

/** About: the app, its version, feedback, where photos stay, and whose work it is made with. */
export function AboutPane() {
  const t = useT();
  const version = hostVersion();
  return (
    <>
      <div className="flex items-center gap-4">
        <AppMark />
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-(length:--text-title) font-medium whitespace-nowrap">
            {appConfig.name}
          </span>
          <span className="font-mono text-xs whitespace-nowrap text-muted-foreground">
            {version
              ? t('Version {version} · updates when it starts', { version })
              : t('Web · updates with the page')}
          </span>
        </div>
      </div>
      <Button
        variant="ghost"
        className="h-[42px] w-full justify-start gap-3 rounded-lg px-3 font-normal"
        onClick={() => {
          // One dialog at a time: the form takes Settings' place.
          closeSettings();
          useFeedbackStore.getState().openFeedback();
        }}
      >
        <span className="flex-1 text-left whitespace-nowrap">
          {t('Send feedback')}
        </span>
        <ChevronRightIcon aria-hidden className="text-faint" />
      </Button>
      <SettingsNote>
        {t(
          'Your photos are edited on {device} and never uploaded. Only an AI you connect sees them, and only when it asks.',
          { device: t(hostWords().device) },
        )}
      </SettingsNote>
      <SettingsNote>{GAIN_MAP_NOTICE}</SettingsNote>
      <SettingsNote>
        {rich(
          t(
            'AVIF files are made with {jsquash}, {libavif} and {libaom}, under the {patent}.',
          ),
          {
            jsquash: (
              <License
                name="jSquash (Apache 2.0)"
                href="https://raw.githubusercontent.com/jamsinclair/jSquash/main/LICENSE"
              />
            ),
            libavif: (
              <License
                name="libavif (BSD)"
                href="https://raw.githubusercontent.com/AOMediaCodec/libavif/main/LICENSE"
              />
            ),
            libaom: (
              <License
                name="libaom (BSD)"
                href="https://aomedia.googlesource.com/aom/+/refs/heads/main/LICENSE"
              />
            ),
            patent: (
              <License
                name="AOM Patent License 1.0"
                href="https://aomedia.org/license/patent-license/"
              />
            ),
          },
        )}
      </SettingsNote>
    </>
  );
}
