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
  shortcuts: {
    title: 'Layers (Pro)',
    keys: [
      ['⇧-click / ⌘-click', 'Pick several'],
      ['⌘G / ⇧⌘G', 'Group on a layer / ungroup'],
      ['⌘J', 'Duplicate'],
      ['⌫', 'Delete'],
      ['/', 'Lock or unlock'],
      ['⌘] / ⌘[', 'Move up / down'],
      ['⌥] / ⌥[', 'Select the layer above / below'],
      ['← ↑ → ↓', 'Nudge the selected box 1 px (⇧ 10 px)'],
    ],
  },
});
