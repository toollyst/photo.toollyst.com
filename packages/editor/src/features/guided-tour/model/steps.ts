import type { Side } from 'driver.js';

import { msg } from '../../../shared/i18n';

export type TourStep = {
  /** The first visible match is highlighted; a step with none is skipped. */
  target: string;
  /** In English, like the description: said when the tour runs. */
  title: string;
  /** Plain text plus `<kbd>`. */
  description: string;
  side?: Side;
};

const OPEN_PHOTO = '[data-tour="open-photo"]';
const SAMPLES = '[data-tour="samples"]';
const SEARCH = '[data-tour="search"]';
/** On screen with a photo open, in Pro. */
const CANVAS_TOOLS = '[data-tour="canvas-tools"]';

/** Desktop: every window is on screen, so the tour points at each one. */
export const TOUR_STEPS: TourStep[] = [
  {
    target: OPEN_PHOTO,
    title: msg('Open a photo'),
    description: msg(
      'Drop it here, paste it with <kbd>⌘V</kbd>, or choose a file. It never leaves your device.',
    ),
  },
  {
    target: SAMPLES,
    title: msg('Or start from a sample'),
    description: msg(
      'See every recipe on a sample photo, and open the one you like.',
    ),
  },
  {
    target: '.ws-tools',
    title: msg('Add tools, elements and recipes'),
    description: msg(
      'Tools change the photo. Elements are text, shapes and ready-made layers. A recipe adds many at once.',
    ),
    side: 'left',
  },
  {
    target: '.ws-steps',
    title: msg('Stack your layers'),
    description: msg(
      'The newest layer is on top and the photo at the bottom. A layer holds text, shapes and images. Drag to reorder, hide one to compare, and undo anything with <kbd>⌘Z</kbd>.',
    ),
    side: 'right',
  },
  {
    target: CANVAS_TOOLS,
    title: msg('Draw on the photo'),
    description: msg(
      'Move, text, brush and shapes, as in Photoshop: <kbd>V</kbd>, <kbd>T</kbd>, <kbd>B</kbd>, <kbd>U</kbd>. Press <kbd>?</kbd> for every shortcut.',
    ),
    side: 'right',
  },
  {
    target: '.ws-settings',
    title: msg('Fine-tune in Properties'),
    description: msg(
      'Change the selected layer here. The canvas updates as you go.',
    ),
    side: 'left',
  },
  {
    target: '.ws-photos',
    title: msg('Work on several photos'),
    description: msg(
      'Each photo keeps its own layers. Switch between them here or with the tabs above the canvas.',
    ),
    side: 'right',
  },
  {
    target: SEARCH,
    title: msg('Find anything'),
    description: msg(
      'Press <kbd>⌘K</kbd> to search tools, recipes and commands. You can replay this tour from there or from Start.',
    ),
    side: 'bottom',
  },
];

/** Below `lg` one view fills the screen, so the tour points at the bottom tabs. */
export const COMPACT_TOUR_STEPS: TourStep[] = [
  {
    target: OPEN_PHOTO,
    title: msg('Open a photo'),
    description: msg(
      'Choose a photo or paste one. It never leaves your device.',
    ),
  },
  {
    target: SAMPLES,
    title: msg('Or start from a sample'),
    description: msg(
      'See every recipe on a sample photo, and open the one you like.',
    ),
  },
  {
    target: '[data-tour="nav-tools"]',
    title: msg('Pick a tool'),
    description: msg('Tap a tool to add it to your photo as a layer.'),
    side: 'top',
  },
  {
    target: '[data-tour="nav-settings"]',
    title: msg('Fine-tune in Properties'),
    description: msg('Change the selected layer here.'),
    side: 'top',
  },
  {
    target: '[data-tour="nav-photos"]',
    title: msg('Photos and layers'),
    description: msg(
      'Switch photos, and reorder, hide or remove their layers.',
    ),
    side: 'top',
  },
  {
    target: SEARCH,
    title: msg('Find anything'),
    description: msg(
      'Search tools, recipes and commands. You can replay this tour from there or from Start.',
    ),
    side: 'bottom',
  },
];
