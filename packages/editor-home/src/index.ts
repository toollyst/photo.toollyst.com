// Home: the studio's screen while nothing is open (designs 01, 01b, 02, 18).
// A panel of the editor: it builds on @photo/editor's public API, knows no
// other panel, and the distribution registers it. Its samples come from the
// source the distribution registers with the editor.

export { NewCanvasDialog } from './features/new-canvas';
export { HomeDialogs, HomeScreen, homePanel } from './widgets/home-screen';
