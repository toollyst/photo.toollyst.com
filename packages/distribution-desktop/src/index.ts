// The desktop distribution: what the desktop app ships, composed once at
// start: the studio with Home, the editor, samples and the AI, the app's platform
// over its preload bridge, and the outside agents the person paired, served
// by the window's Director. No ads, no analytics and no site: those are the
// web's. Knows no router: the app hands in its link and image.

export { DesktopProviders } from './providers';
export { startDesktopDistribution } from './start';
export { Workspace } from './workspace';
