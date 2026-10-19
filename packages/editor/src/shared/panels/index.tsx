import type { LucideIcon } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';

import type { KeyGroup } from '../keymap';
import type { SettingsSection } from '../settings';

// The studio's panels. A panel is defined once (`definePanel`) and
// registered at start; the shell draws what fills each place. Panels never
// import each other, and the shell imports none of them.

/**
 * The studio's places (release 1) and what the shell hands each: Home while
 * nothing is open, the editor once a photo is. Each distribution fills them
 * with its own screens and parts.
 */
export type PlaceProps = {
  /** The Home screen; `content` is the route's own (the web's site text). */
  home: { content: ReactNode };
  /** Home's top: the AI's orb and Start with AI (desktop), the way to the Mac app (web). */
  'home-hero': Record<never, never>;
  /** The editor for the open photo. */
  editor: { photoId: string };
  /** At the dock's end: the AI's orb on desktop, nothing on the web. */
  'dock-end': { photoId: string };
  /** One layer over the whole editor: the AI at work. */
  overlay: { photoId: string };
};

export type PlaceName = keyof PlaceProps;

export type PanelDefinition = {
  id: string;
  /** Its name, in English (`msg('Editor')`). */
  title: string;
  icon: LucideIcon;
  /** Drawn with the shell's inline scripts, to show saved state from the first paint. */
  boot?: ComponentType;
  /** Drawn once over the studio, whatever is open: the panel's dialogs. */
  overlay?: ComponentType;
  places: { [P in PlaceName]?: ComponentType<PlaceProps[P]> };
  /** Its own sections of Settings (the AI's). */
  settings?: SettingsSection[];
  /**
   * The keys it answers: the keymap's rows (shared/keymap), listed and
   * bound in Settings › Keys. A handler asks `keyCommand` for their ids.
   */
  keys?: KeyGroup[];
};

export const definePanel = (panel: PanelDefinition): PanelDefinition => panel;

let registered: PanelDefinition[] = [];

/** Sets the studio's panels; a place shows the first that fills it. */
export function registerPanels(panels: PanelDefinition[]) {
  registered = panels;
}

export const panels = (): readonly PanelDefinition[] => registered;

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
  return <Component {...props} />;
}

/** Whether a registered panel fills the place, e.g. to leave room for it. */
export const placeFilled = (name: PlaceName): boolean =>
  registered.some((panel) => panel.places[name]);
