import type { LucideIcon } from 'lucide-react';
import {
  type ComponentType,
  type ReactNode,
  useSyncExternalStore,
} from 'react';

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

/**
 * A panel whose code comes apart from the page's, once Home is on the
 * screen (`loadPanels`): the first screen doesn't wait for the editor's.
 * `fills`: the places it is waited for in.
 */
export type LaterPanel = {
  fills: readonly PlaceName[];
  load: () => Promise<PanelDefinition>;
};

export const laterPanel = (panel: LaterPanel): LaterPanel => panel;

const isLater = (panel: PanelDefinition | LaterPanel): panel is LaterPanel =>
  'load' in panel;

type Registry = {
  /** Those whose code is here, in the order they were registered. */
  here: readonly PanelDefinition[];
  /** Those still to come. */
  later: readonly LaterPanel[];
};

let all: readonly (PanelDefinition | LaterPanel)[] = [];
let registry: Registry = { here: [], later: [] };
const listeners = new Set<() => void>();

function show(next: typeof all) {
  all = next;
  registry = {
    here: all.filter((panel) => !isLater(panel)) as PanelDefinition[],
    later: all.filter(isLater),
  };
  for (const listener of listeners) listener();
}

/** Sets the studio's panels; a place shows the first that fills it. */
export const registerPanels = (
  panels: readonly (PanelDefinition | LaterPanel)[],
) => show(panels);

/** Tells when a panel's code came. Returns the stop. */
export function whenPanelsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const coming = new Map<LaterPanel, Promise<void>>();

/** Brings the code of every panel still to come. */
export async function loadPanels(): Promise<void> {
  await Promise.all(
    registry.later.map((later) => {
      const known = coming.get(later);
      if (known) return known;
      const loading = later
        .load()
        .then((panel) =>
          show(all.map((each) => (each === later ? panel : each))),
        )
        // Not there this time (offline, on the web): asked for again.
        .finally(() => coming.delete(later));
      coming.set(later, loading);
      return loading;
    }),
  );
}

export const panels = (): readonly PanelDefinition[] => registry.here;

const useRegistry = () =>
  useSyncExternalStore(
    whenPanelsChange,
    () => registry,
    () => registry,
  );

/** `panels` while rendering: draws again when one's code came. */
export const usePanels = () => useRegistry().here;

/** Whether the panel that fills a place is still to come. */
export const usePlaceComing = (name: PlaceName): boolean =>
  useRegistry().later.some(({ fills }) => fills.includes(name));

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
  const registered = usePanels();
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
  panels().some((panel) => panel.places[name]);
