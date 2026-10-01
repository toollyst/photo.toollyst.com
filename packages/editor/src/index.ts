// The editor: the workspace (Quick and Pro), its windows and what they share.
// It knows no router and no platform: the app registers a host (links,
// images) before it renders, and places the editor on its pages.
//
// What the site's pages use (open a photo, see samples, take the tour) is
// exported by name here; nothing else outside this package reaches inside.
// This entry is for client code. Server components take the workspace from
// `/workspace` and the product's settings from `/config`, so they do not load
// the editor's hooks.

export { usePhotoStore } from './entities/photo';
export { useAppViewStore } from './features/app-view';
export { startTour, useFirstVisitTour } from './features/guided-tour';
export { PhotoDropzone } from './features/open-photo';
export { toolRecipe } from './features/presets';
export { showSamples } from './features/samples';
export { useFeedbackStore } from './features/send-feedback';
export { useLayoutStore } from './features/workspace-layout';
export { type WorkspaceAds, WorkspaceLayout } from './pages/workspace';
export { appConfig } from './shared/config/app';
export {
  type Host,
  type HostImageProps,
  type HostLinkProps,
  registerHost,
} from './shared/host';
export { COMPACT_QUERY, matchesQuery } from './shared/lib/use-media-query';
export { cn } from './shared/lib/utils';
