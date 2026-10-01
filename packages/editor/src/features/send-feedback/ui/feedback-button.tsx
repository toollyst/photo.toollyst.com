'use client';

import { MessageSquareTextIcon } from 'lucide-react';

import { IconButton } from '../../../shared/ui/icon-button';

import { useFeedbackStore } from '../model/store';

export function FeedbackButton({ className }: { className?: string }) {
  const openFeedback = useFeedbackStore((s) => s.openFeedback);
  return (
    <IconButton
      className={className}
      label="Send feedback"
      icon={<MessageSquareTextIcon />}
      onClick={() => openFeedback()}
    />
  );
}
