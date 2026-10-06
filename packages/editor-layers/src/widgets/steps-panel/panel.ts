import { definePanel, msg } from '@photo/editor';
import { LayersIcon } from 'lucide-react';
import { StepsPanel } from './ui/steps-panel';

/** What is stacked on the photo, newest on top. On phones it shares the Photos tab. */
export const layersPanel = definePanel({
  // "steps" in code and in saved layouts; people see Layers.
  id: 'steps',
  title: msg('Layers'),
  icon: LayersIcon,
  places: { 'left-bottom': StepsPanel },
  shortcuts: {
    title: msg('Layers (Pro)'),
    keys: [
      ['⇧-click / ⌘-click', msg('Pick several')],
      ['⌘G / ⇧⌘G', msg('Group on a layer / ungroup')],
      ['⌘J', msg('Duplicate')],
      ['⌫', msg('Delete')],
      ['/', msg('Lock or unlock')],
      ['⌘] / ⌘[', msg('Move up / down')],
      ['⌥] / ⌥[', msg('Select the layer above / below')],
      ['← ↑ → ↓', msg('Nudge the selected box 1 px (⇧ 10 px)')],
    ],
  },
});
