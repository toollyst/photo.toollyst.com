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
import { CopyIcon, MailIcon } from 'lucide-react';
import { useState } from 'react';
import { appConfig } from '../../../shared/config/app';
import { clipboard } from '../../../shared/platform';
import { HelpTip } from '../../../shared/ui/help-tip';
import { IconButton } from '../../../shared/ui/icon-button';
import {
  collectDiagnostics,
  FEEDBACK_KINDS,
  type FeedbackKind,
  feedbackMailto,
  feedbackText,
} from '../model/mail';
import { useFeedbackStore } from '../model/store';

async function copy(text: string, what: string) {
  try {
    await clipboard().writeText(text);
    toast.add({ type: 'success', title: `${what} copied` });
  } catch {
    toast.add({
      type: 'error',
      title: `Couldn’t copy the ${what.toLowerCase()}`,
      description: 'Select the text and copy it yourself.',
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
          <DialogTitle>Send feedback</DialogTitle>
          <DialogDescription>
            This opens your email app with the message ready to send. Photos are
            never attached.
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
            aria-label="Feedback type"
          >
            {FEEDBACK_KINDS.map((item) => (
              <ToggleGroupItem
                key={item.id}
                value={item.id}
                className="aria-pressed:border-brand/50 aria-pressed:bg-brand/10 aria-pressed:text-brand"
              >
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <Textarea
            id="feedback-message"
            aria-label="Message"
            placeholder={placeholder}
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
            <label htmlFor="feedback-details">Include browser details</label>
            <HelpTip label="What browser details are included">
              <p>
                The page, browser, language and window size, plus whether this
                browser can keep history. No photos, file names or personal
                data.
              </p>
            </HelpTip>
          </div>
        </div>

        {tried ? (
          <p className="text-xs text-muted-foreground">
            Nothing opened? Copy the message and send it to{' '}
            <span className="font-mono break-all text-foreground select-all">
              {appConfig.contactEmail}
            </span>
            .
          </p>
        ) : null}

        <DialogFooter className="flex-row items-center justify-between gap-2">
          <ButtonGroup>
            <IconButton
              variant="outline"
              className="bg-background"
              label="Copy email address"
              icon={<MailIcon />}
              onClick={() => void copy(appConfig.contactEmail, 'Email address')}
            />
            <IconButton
              variant="outline"
              className="bg-background"
              label="Copy message"
              disabled={!ready}
              icon={<CopyIcon />}
              onClick={() =>
                void copy(feedbackText(message, diagnostics), 'Message')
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
            Open email app
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
