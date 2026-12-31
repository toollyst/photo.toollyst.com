// @photo/director-tools: what the Director serves
// (docs/ai-and-platform.md §5). The document (the open photos, their
// layers, and every edit of @photo/doc as a tool), rendering a photo to look at, the
// workspace (what the person sees), and a script that calls
// them all at once with a lookup that describes them. Each is made from a
// small Deps type the window fills in, so none knows the store, the render
// worker or a model. Only LISTED_TOOLS are listed; every tool is callable.

export {
  type CheckDeps,
  createCheckProvider,
  type PhotoPixels,
  type PixelPart,
} from './check/provider';
export type {
  AutoSyncing,
  DocumentDeps,
  Editing,
  HistoryEdit,
  Library,
  OpenEyesFound,
  PhotoAccess,
  PhotoHistory,
  PhotoOpening,
  PhotoView,
  RecentWork,
  RecentWorks,
  Taken,
  UndoHistory,
  WindowPorts,
  WorkSyncing,
} from './document/deps';
export type { MadePhotoView, MergeDeps } from './document/merge';
export { createDocumentProvider } from './document/provider';
export { createFilesProvider, type FilesDeps } from './files/provider';
export { DIRECTOR_INSTRUCTIONS, LISTED_TOOLS } from './instructions';
export {
  createModelsProvider,
  type ModelItemView,
  type ModelsDeps,
} from './models/provider';
export type { BeforeAfterDeps } from './render/before-after';
export type { BookDeps } from './render/book-photos';
export type {
  ExportDeps,
  ExportedPhotoFile,
} from './render/export-photos';
export type { PrintDeps } from './render/print-photos';
export {
  createRenderProvider,
  DEFAULT_SIZE,
  type ExportedFile,
  type Proof,
  type RenderDeps,
  type RenderedPhoto,
} from './render/provider';
export type { SlideshowDeps } from './render/slideshow-photos';
export type { WebGalleryDeps } from './render/web-gallery';
export {
  createRunProvider,
  type RunDeps,
  type RunNarration,
  type RunNarrator,
  type SandboxJob,
  type SandboxOutcome,
} from './run/provider';
export { propInput, toolFields, toolInput } from './schema';
export {
  createWorkspaceProvider,
  type ShowTarget,
  type WorkspaceDeps,
  type WorkspaceView,
} from './workspace/provider';
