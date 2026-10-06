'use client';

import { Button } from '@photo/ui/components/button';
import { HelpTip, IconButton } from '@photo/ui-fields';
import { CheckIcon, EyeIcon, SparklesIcon, XIcon } from 'lucide-react';
import { useT } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { cn } from '../../../shared/lib/utils';
import { useProposalCompare } from '../model/compare';
import { useProposalStore } from '../model/store';

/**
 * Shown while an agent's changes to the open photo wait for the person:
 * what is proposed, a look at the photo as it is, Discard and Accept.
 * Accept commits them as one edit, so one undo takes them back.
 */
export function ProposalBar({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const proposal = useProposalStore((s) => s.proposals[photoId]);
  const setHolding = useProposalCompare((s) => s.setHolding);
  const t = useT();
  if (!proposal) return null;
  const { accept, discard } = useProposalStore.getState();
  const count = proposal.labels.length;
  const hold = {
    onPointerDown: () => setHolding(true),
    onPointerUp: () => setHolding(false),
    onPointerLeave: () => setHolding(false),
    onPointerCancel: () => setHolding(false),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === ' ' || event.key === 'Enter') setHolding(true);
    },
    onKeyUp: () => setHolding(false),
    onBlur: () => setHolding(false),
  };
  return (
    <section
      aria-label={t('Proposed changes')}
      className={cn(
        'flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b bg-brand/10 px-3 py-1.5',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <SparklesIcon className="size-4 shrink-0 text-brand" />
        <span className="text-sm font-semibold whitespace-nowrap">
          {count === 1
            ? t('1 proposed change')
            : t('{count} proposed changes', { count })}
        </span>
        <HelpTip label={t('What is proposed')}>
          <p className="[overflow-wrap:anywhere]">
            {t(
              'From {name}. The preview shows the photo with these changes; nothing is changed until you accept.',
              { name: shortenMiddle(proposal.by, 60) },
            )}
          </p>
          <ol className="grid list-decimal grid-cols-1 gap-0.5 pl-4">
            {proposal.labels.map((label, index) => (
              // Labels repeat ("Add Blur" twice); their place tells them apart.
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list in order
              <li key={index} className="[overflow-wrap:anywhere]">
                {t(label)}
              </li>
            ))}
          </ol>
        </HelpTip>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <IconButton
          label={t('Hold to see the photo as it is')}
          icon={<EyeIcon />}
          {...hold}
        />
        <IconButton
          label={t('Discard the proposed changes')}
          icon={<XIcon />}
          onClick={() => discard(photoId)}
        />
        <Button size="sm" onClick={() => accept(photoId)}>
          <CheckIcon />
          {t('Accept')}
        </Button>
      </div>
    </section>
  );
}
