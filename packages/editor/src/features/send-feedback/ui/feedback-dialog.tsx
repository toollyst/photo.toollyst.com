'use client';

import { Button } from '@photo/ui/components/button';
import { ButtonGroup } from '@photo/ui/components/button-group';
import { Checkbox } from '@photo/ui/components/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Textarea } from '@photo/ui/components/textarea';
import { toast } from '@photo/ui/components/toast';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { HelpTip, IconButton } from '@photo/ui-fields';
import { CopyIcon, MailIcon } from 'lucide-react';
import { useState } from 'react';
import { appConfig } from '../../../shared/config/app';
import { hostWords } from '../../../shared/host';
import { msg, rich, translate, useT } from '../../../shared/i18n';
import { clipboard } from '../../../shared/platform';
import {
  collectDiagnostics,
  FEEDBACK_KINDS,
  type FeedbackKind,
  feedbackFits,
  feedbackMailto,
  feedbackText,
} from '../model/mail';
import { useFeedbackStore } from '../model/store';

/** What the toast says of each thing copied. */
const COPIED = {
  address: {
    done: msg('Email address copied'),
    failed: msg('Couldn’t copy the email address'),
  },
  message: {
    done: msg('Message copied'),
    failed: msg('Couldn’t copy the message'),
  },
};

async function copy(text: string, what: keyof typeof COPIED) {
  try {
    await clipboard().writeText(text);
    toast.add({ type: 'success', title: translate(COPIED[what].done) });
  } catch {
    toast.add({
      type: 'error',
      title: translate(COPIED[what].failed),
      description: translate('Select the text and copy it yourself.'),
    });
  }
}

type FeedbackDialogProps = {
  /** App state worth adding to bug reports, e.g. browser storage support. */
  getAppDetails?: () => Record<string, string>;
};

/** Writes feedback and hands it to the person's email app. There is no server to send it. */
export function FeedbackDialog({ getAppDetails }: FeedbackDialogProps) {
  const { open, kind, setOpen, openFeedback } = useFeedbackStore();
  const [message, setMessage] = useState('');
  const [details, setDetails] = useState<boolean | null>(null);
  const [tried, setTried] = useState(false);
  const t = useT();

  const includeDetails = details ?? kind === 'bug';
  const diagnostics =
    open && includeDetails ? collectDiagnostics(getAppDetails?.()) : null;
  const placeholder = FEEDBACK_KINDS.find((k) => k.id === kind)?.placeholder;
  const ready = message.trim().length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setTried(false);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('Send feedback')}</DialogTitle>
          <DialogDescription>
            {t(
              'This opens your email app with the message ready to send. Photos are never attached.',
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-4">
          <ToggleGroup
            variant="outline"
            value={[kind]}
            onValueChange={(value) => {
              const next = value[0] as FeedbackKind | undefined;
              if (next) openFeedback(next);
            }}
            aria-label={t('Feedback type')}
          >
            {FEEDBACK_KINDS.map((item) => (
              <ToggleGroupItem
                key={item.id}
                value={item.id}
                className="aria-pressed:border-brand/50 aria-pressed:bg-brand/10 aria-pressed:text-brand"
              >
                {t(item.label)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <Textarea
            id="feedback-message"
            aria-label={t('Message')}
            placeholder={placeholder && t(placeholder)}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="min-h-32"
          />

          <div className="flex items-center gap-2 text-sm">
            <Checkbox
              id="feedback-details"
              checked={includeDetails}
              onCheckedChange={(checked) => setDetails(checked === true)}
            />
            <label htmlFor="feedback-details">
              {t('Include browser details')}
            </label>
            <HelpTip label={t('What browser details are included')}>
              <p>
                {t(
                  'The page, browser, language and window size, plus whether {device} can keep history. No photos, file names or personal data.',
                  { device: t(hostWords().device) },
                )}
              </p>
            </HelpTip>
          </div>
        </div>

        {ready && !feedbackFits(kind, message, diagnostics) ? (
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {t(
              'This is too long for an email link: the email gets only its start. Copy the message and paste it into the email.',
            )}
          </p>
        ) : null}

        {tried ? (
          <p className="text-xs text-muted-foreground">
            {rich(
              t('Nothing opened? Copy the message and send it to {email}.'),
              {
                email: (
                  <span className="font-mono break-all text-foreground select-all">
                    {appConfig.contactEmail}
                  </span>
                ),
              },
            )}
          </p>
        ) : null}

        <DialogFooter className="flex-row items-center justify-between gap-2">
          <ButtonGroup>
            <IconButton
              variant="outline"
              className="bg-background"
              label={t('Copy email address')}
              icon={<MailIcon />}
              onClick={() => void copy(appConfig.contactEmail, 'address')}
            />
            <IconButton
              variant="outline"
              className="bg-background"
              label={t('Copy message')}
              disabled={!ready}
              icon={<CopyIcon />}
              onClick={() =>
                void copy(feedbackText(message, diagnostics), 'message')
              }
            />
          </ButtonGroup>
          <Button
            nativeButton={false}
            disabled={!ready}
            render={
              <a
                href={
                  ready ? feedbackMailto(kind, message, diagnostics) : undefined
                }
              />
            }
            onClick={() => setTried(true)}
          >
            {t('Open email app')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
