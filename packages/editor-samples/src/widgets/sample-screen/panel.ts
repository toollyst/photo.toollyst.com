import { definePanel, msg } from '@photo/editor';
import { SparklesIcon } from 'lucide-react';

import { SampleLayer } from './ui/sample-layer';

/**
 * A sample opened in the studio (19–21): its card over the editor, and the
 * replay of how it was made. The stage draws the replayed moment
 * (`ReplayPicture`); a layer pressed in the stack shows it then (`momentOf`).
 */
export const samplePanel = definePanel({
  id: 'sample',
  title: msg('Sample'),
  icon: SparklesIcon,
  places: { overlay: SampleLayer },
});
