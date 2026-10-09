'use client';

import { IconButton } from '@photo/ui-fields';
import { MessageSquareHeartIcon } from 'lucide-react';
import { useT } from '../../../shared/i18n';
import { useFeedbackStore } from '../model/store';

export function FeedbackButton({ className }: { className?: string }) {
  const openFeedback = useFeedbackStore((s) => s.openFeedback);
  const t = useT();
  return (
    <IconButton
      className={className}
      label={t('Send feedback')}
      icon={<MessageSquareHeartIcon />}
      onClick={() => openFeedback()}
    />
  );
}
