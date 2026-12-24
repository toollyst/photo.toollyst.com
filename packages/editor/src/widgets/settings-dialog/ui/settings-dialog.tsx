'use client';

import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@photo/ui/components/dialog';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@photo/ui/components/tabs';
import { IconButton } from '@photo/ui-fields';
import { XIcon } from 'lucide-react';

import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import {
  closeSettings,
  showSettingsSection,
  useSettings,
} from '../../../shared/settings';
import { settingsSections } from '../model/sections';

/**
 * Settings: one dialog, its sections on the left (a row on top when the
 * window is narrow) and the picked one on the right. The editor's sections
 * and the panels' (the AI), in order; from the gear beside Send feedback,
 * the app's menu (⌘,), and anything that opens a section of it.
 */
export function SettingsDialog() {
  const t = useT();
  const open = useSettings((s) => s.open);
  const asked = useSettings((s) => s.section);
  const sections = settingsSections();
  const current =
    sections.find((section) => section.id === asked)?.id ?? sections[0]?.id;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeSettings()}>
      <DialogContent
        showCloseButton={false}
        className="h-[min(620px,calc(100dvh-2rem))] w-[900px] max-sm:h-[calc(100dvh-2rem)] gap-0 overflow-hidden rounded-(--radius-dialog) bg-popover/95 p-0 font-studio text-(length:--text-ui) backdrop-blur-xl sm:max-w-[min(900px,calc(100%-2rem))]"
      >
        <Tabs
          orientation="vertical"
          value={current}
          onValueChange={(value) => showSettingsSection(String(value))}
          className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-0 sm:grid-cols-[220px_minmax(0,1fr)] sm:grid-rows-1"
        >
          <div className="flex min-w-0 flex-col gap-3.5 border-b border-border bg-foreground/[0.025] px-3 pt-5 pb-3 max-sm:pt-3 sm:border-r sm:border-b-0 sm:pb-4">
            <DialogTitle className="mx-2.5 text-(length:--text-title) font-medium whitespace-nowrap max-sm:sr-only">
              {t('Settings')}
            </DialogTitle>
            <TabsList
              aria-label={t('Settings')}
              className="h-auto w-full items-stretch justify-start gap-0.5 overflow-x-auto rounded-none bg-transparent p-0 scrollbar-none group-data-vertical/tabs:flex-row sm:overflow-visible sm:group-data-vertical/tabs:flex-col"
            >
              {sections.map(({ id, title, icon: Icon, tint, Badge }) => (
                <TabsTrigger
                  key={id}
                  value={id}
                  className="h-9 flex-none justify-start gap-2.5 rounded-lg border-0 px-2.5 text-(length:--text-ui) font-normal text-muted-foreground after:hidden group-data-vertical/tabs:w-auto group-data-vertical/tabs:px-2.5 group-data-vertical/tabs:py-0 hover:bg-foreground/5 data-active:bg-foreground/[0.08] data-active:text-foreground sm:group-data-vertical/tabs:w-full dark:text-muted-foreground dark:data-active:border-transparent dark:data-active:bg-foreground/[0.08]"
                >
                  <span
                    aria-hidden
                    className={cn(
                      'grid size-[22px] shrink-0 place-items-center rounded-md text-foreground',
                      tint,
                    )}
                  >
                    <Icon className="size-3.5" />
                  </span>
                  <span className="flex-1 text-left">{t(title)}</span>
                  {Badge ? <Badge /> : null}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {sections.map(({ id, title, Pane }) => (
            <TabsContent
              key={id}
              value={id}
              // The one left stays a frame or two more, inert: beside it the
              // picked one would show in the list's narrow column first.
              className="@container/settings flex min-h-0 min-w-0 flex-col gap-[22px] overflow-y-auto px-5 pt-[18px] pb-6 text-(length:--text-ui) scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent sm:px-7 sm:pt-[22px] inert:hidden"
            >
              <div className="flex min-h-[34px] items-center gap-3">
                <h3 className="m-0 flex-1 text-(length:--text-title) font-medium whitespace-nowrap">
                  {t(title)}
                </h3>
                <IconButton
                  label={t('Close')}
                  shortcut="Esc"
                  icon={<XIcon />}
                  className="rounded-lg bg-foreground/5"
                  onClick={closeSettings}
                />
              </div>
              <Pane />
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
