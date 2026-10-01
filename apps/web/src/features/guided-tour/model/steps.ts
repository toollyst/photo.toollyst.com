import type { Side } from 'driver.js';

export type TourStep = {
  /** The first visible match is highlighted; a step with none is skipped. */
  target: string;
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
    title: 'Open a photo',
    description:
      'Drop it here, paste it with <kbd>⌘V</kbd>, or choose a file. It never leaves your device.',
  },
  {
    target: SAMPLES,
    title: 'Or start from a sample',
    description:
      'See every recipe on a sample photo, and open the one you like.',
  },
  {
    target: '.ws-tools',
    title: 'Add tools, elements and recipes',
    description:
      'Tools change the photo. Elements are text, shapes and ready-made layers. A recipe adds many at once.',
    side: 'left',
  },
  {
    target: '.ws-steps',
    title: 'Stack your layers',
    description:
      'The newest layer is on top and the photo at the bottom. A layer holds text, shapes and images. Drag to reorder, hide one to compare, and undo anything with <kbd>⌘Z</kbd>.',
    side: 'right',
  },
  {
    target: CANVAS_TOOLS,
    title: 'Draw on the photo',
    description:
      'Move, text, brush and shapes, as in Photoshop: <kbd>V</kbd>, <kbd>T</kbd>, <kbd>B</kbd>, <kbd>U</kbd>. Press <kbd>?</kbd> for every shortcut.',
    side: 'right',
  },
  {
    target: '.ws-settings',
    title: 'Fine-tune in Properties',
    description:
      'Change the selected layer here. The canvas updates as you go.',
    side: 'left',
  },
  {
    target: '.ws-photos',
    title: 'Work on several photos',
    description:
      'Each photo keeps its own layers. Switch between them here or with the tabs above the canvas.',
    side: 'right',
  },
  {
    target: SEARCH,
    title: 'Find anything',
    description:
      'Press <kbd>⌘K</kbd> to search tools, recipes and commands. You can replay this tour from there or from Start.',
    side: 'bottom',
  },
];

/** Below `lg` one view fills the screen, so the tour points at the bottom tabs. */
export const COMPACT_TOUR_STEPS: TourStep[] = [
  {
    target: OPEN_PHOTO,
    title: 'Open a photo',
    description: 'Choose a photo or paste one. It never leaves your device.',
  },
  {
    target: SAMPLES,
    title: 'Or start from a sample',
    description:
      'See every recipe on a sample photo, and open the one you like.',
  },
  {
    target: '[data-tour="nav-tools"]',
    title: 'Pick a tool',
    description: 'Tap a tool to add it to your photo as a layer.',
    side: 'top',
  },
  {
    target: '[data-tour="nav-settings"]',
    title: 'Fine-tune in Properties',
    description: 'Change the selected layer here.',
    side: 'top',
  },
  {
    target: '[data-tour="nav-photos"]',
    title: 'Photos and layers',
    description: 'Switch photos, and reorder, hide or remove their layers.',
    side: 'top',
  },
  {
    target: SEARCH,
    title: 'Find anything',
    description:
      'Search tools, recipes and commands. You can replay this tour from there or from Start.',
    side: 'bottom',
  },
];
