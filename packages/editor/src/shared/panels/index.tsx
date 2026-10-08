import type { LucideIcon } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';

// The workspace's panels. A panel is defined once (`definePanel`) and
// registered at start; the shell places it, and the Windows menu, the phone
// tabs, the window shortcuts and ⌘K are made from the same list. Panels never
// import each other, and the shell imports none of them.

/**
 * The places of the workspace shell and what the shell hands each.
 * Pro has two docked windows on each side and the open photo in the middle;
 * Quick has its own four; `start` stands in for the Start page while open.
 */
export type PlaceProps = {
  'left-top': { className?: string };
  'left-bottom': { className?: string };
  'right-top': { className?: string };
  'right-bottom': { className?: string };
  stage: { photoId: string };
  'quick-nav': { className?: string };
  'quick-stage': { photoId: string; className?: string };
  'quick-strip': { photoId: string; className?: string };
  'quick-panel': { photoId: string; ad: ReactNode; className?: string };
  start: { quick: boolean };
  /** In the header, before feedback and the theme: a panel's own button. */
  header: { className?: string };
  // The studio (release 1): Home while nothing is open, the editor once a
  // photo is. Each distribution fills these with its own screens and parts.
  /** The Home screen; `content` is the route's own (the web's site text). */
  home: { content: ReactNode };
  /** Home's top: the orb and the two ways in (desktop), the site's heading (web). */
  'home-hero': Record<never, never>;
  /** The editor for the open photo. */
  editor: { photoId: string };
  /** At the dock's end: the AI's orb on desktop, nothing on the web. */
  'dock-end': { photoId: string };
  /** One layer over the whole editor: the AI at work, a sample replaying. */
  overlay: { photoId: string };
};

export type PlaceName = keyof PlaceProps;

const DOCKS = {
  'left-top': 'left',
  'left-bottom': 'left',
  'right-top': 'right',
  'right-bottom': 'right',
} as const satisfies Partial<Record<PlaceName, 'left' | 'right'>>;

/** Closes ⌘K, then runs the action: what a command's `onSelect` takes. */
export type RunCommand = (action: () => void) => () => void;

/**
 * A panel's keys, as one group of the shortcuts list. Its texts are English,
 * marked with `msg()`; the list says them in the reader's language.
 */
export type ShortcutGroup = {
  title: string;
  /** The key as shown ("⌘J") and what it does. */
  keys: [key: string, what: string][];
};

export type PanelDefinition = {
  /**
   * Also its CSS hook (`ws-<id>`), its key in the saved layout and its phone
   * view, so it stays the same once people have saved layouts.
   */
  id: string;
  /**
   * The window's name in menus, tabs and ⌘K: in English (`msg('Layers')`),
   * said in the reader's language where the shell shows it.
   */
  title: string;
  icon: LucideIcon;
  /** Has a tab of its own in the phone's bottom bar. */
  mobileTab?: boolean;
  /** Its groups in ⌘K, drawn in the palette's list before the shell's own. */
  commands?: ComponentType<{ run: RunCommand }>;
  /** Its keys in the shortcuts list (?). Kept in step with its handlers. */
  shortcuts?: ShortcutGroup;
  /** Drawn with the shell's inline scripts, to show saved state from the first paint. */
  boot?: ComponentType;
  /** Drawn once over the workspace, whatever is open: the panel's dialogs. */
  overlay?: ComponentType;
  places: { [P in PlaceName]?: ComponentType<PlaceProps[P]> };
};

export const definePanel = (panel: PanelDefinition): PanelDefinition => panel;

let registered: PanelDefinition[] = [];

/** Sets the workspace's panels, in the order of menus and tabs. */
export function registerPanels(panels: PanelDefinition[]) {
  registered = panels;
}

export const panels = (): readonly PanelDefinition[] => registered;

/** A docked window: one the Windows menu and ⇧⌘1–9 hide and show. */
export type WindowPanel = {
  id: string;
  title: string;
  side: 'left' | 'right';
  /** "⇧⌘1": its place in the list. */
  shortcut: string;
};

export function windowPanels(): WindowPanel[] {
  return registered
    .flatMap((panel) => {
      const dock = (Object.keys(DOCKS) as (keyof typeof DOCKS)[]).find(
        (place) => panel.places[place],
      );
      return dock
        ? [{ id: panel.id, title: panel.title, side: DOCKS[dock] }]
        : [];
    })
    .map((panel, index) => ({ ...panel, shortcut: `⇧⌘${index + 1}` }));
}

/** The panels with a tab in the phone's bottom bar, in order. */
export const mobileTabs = (): PanelDefinition[] =>
  registered.filter((panel) => panel.mobileTab);

/** Places that are layers: every panel that fills one draws, in order. */
const STACKED: ReadonlySet<PlaceName> = new Set(['overlay']);

/**
 * What a place shows: the first registered panel that fills it, or, for a
 * layer over the editor (`overlay`), each of them in order.
 */
export function Place<P extends PlaceName>({
  name,
  ...props
}: { name: P } & PlaceProps[P]) {
  if (STACKED.has(name)) {
    return registered.map((panel) => {
      const Layer = panel.places[name] as
        | ComponentType<Record<string, unknown>>
        | undefined;
      return Layer ? <Layer key={panel.id} {...props} /> : null;
    });
  }
  const panel = registered.find((candidate) => candidate.places[name]);
  const Component = panel?.places[name] as
    | ComponentType<Record<string, unknown>>
    | undefined;
  if (!panel || !Component) return null;
  // Docked windows carry their id for the layout's CSS and the tour.
  const className =
    name in DOCKS
      ? [`ws-${panel.id}`, 'className' in props ? props.className : '']
          .filter(Boolean)
          .join(' ')
      : undefined;
  return <Component {...props} {...(className ? { className } : {})} />;
}

/** Whether a registered panel fills the place, e.g. to leave room for it. */
export const placeFilled = (name: PlaceName): boolean =>
  registered.some((panel) => panel.places[name]);
