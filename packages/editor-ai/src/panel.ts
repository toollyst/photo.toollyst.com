import { definePanel } from '@photo/editor';
import { SparklesIcon } from 'lucide-react';

import { AgentsOverlay } from './ui/agents-overlay';
import { AiOverlay } from './ui/ai-overlay';
import { aiSettings } from './ui/ai-settings';
import { DockOrb } from './ui/dock-orb';
import { HomeHero } from './ui/home-hero';

/**
 * The AI in the studio (release 1, desktop): the orb and Start with AI at
 * Home's top, the orb at the dock's end, the AI's layer over the editor
 * while it works, over everything Start with AI's screens, and its section
 * of Settings (Connections). Only a distribution that connects outside agents registers it.
 */
export const agentsPanel = definePanel({
  id: 'agents',
  title: 'AI',
  icon: SparklesIcon,
  overlay: AgentsOverlay,
  places: {
    'home-hero': HomeHero,
    'dock-end': DockOrb,
    overlay: AiOverlay,
  },
  settings: [aiSettings],
});
