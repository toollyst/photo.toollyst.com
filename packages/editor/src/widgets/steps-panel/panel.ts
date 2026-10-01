import { LayersIcon } from 'lucide-react';
import { definePanel } from '../../shared/panels';
import { StepsPanel } from './ui/steps-panel';

/** What is stacked on the photo, newest on top. On phones it shares the Photos tab. */
export const layersPanel = definePanel({
  // "steps" in code and in saved layouts; people see Layers.
  id: 'steps',
  title: 'Layers',
  icon: LayersIcon,
  places: { 'left-bottom': StepsPanel },
});
