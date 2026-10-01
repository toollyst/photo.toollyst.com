import { ZapIcon } from 'lucide-react';
import { definePanel } from '../../shared/panels';
import { QuickNav } from './ui/quick-nav';
import { QuickPanel } from './ui/quick-panel';
import { QuickStage } from './ui/quick-stage';
import { QuickStrip } from './ui/quick-strip';

/** Quick view: the result, the recipes, a few settings and Download. */
export const quickPanel = definePanel({
  id: 'quick',
  title: 'Quick',
  icon: ZapIcon,
  places: {
    'quick-nav': QuickNav,
    'quick-stage': QuickStage,
    'quick-strip': QuickStrip,
    'quick-panel': QuickPanel,
  },
  shortcuts: {
    title: 'Quick',
    keys: [
      ['← / →', 'Next recipe in the reel'],
      ['Hold Compare', 'See the photo before'],
    ],
  },
});
