import { SparklesIcon } from 'lucide-react';
import { definePanel } from '../../shared/panels';
import { SamplesGallery } from './ui/samples-gallery';

/** Samples: every built-in recipe on a sample photo, in place of Start. */
export const samplesPanel = definePanel({
  id: 'samples',
  title: 'Samples',
  icon: SparklesIcon,
  places: { start: SamplesGallery },
});
