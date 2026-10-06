import { definePanel, msg } from '@photo/editor';
import { SparklesIcon } from 'lucide-react';
import { SamplesGallery } from './ui/samples-gallery';

/** Samples: every built-in recipe on a sample photo, in place of Start. */
export const samplesPanel = definePanel({
  id: 'samples',
  title: msg('Samples'),
  icon: SparklesIcon,
  places: { start: SamplesGallery },
});
