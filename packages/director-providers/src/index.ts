// @photo/director-providers: what the Director serves
// (docs/ai-and-platform.md §5). The document (the open photos, their
// layers, the tool catalogue and recipes to read, and every edit of
// @photo/engine-director as a tool), rendering a photo to look at, the
// workspace (what the person sees), and a script that calls
// them all at once with a lookup that describes them. Each is made from a
// small Deps type the window fills in, so none knows the store, the render
// worker or a model. Only LISTED_TOOLS are listed; every tool is callable.

export {
  type CheckDeps,
  createCheckProvider,
  type PhotoPixels,
} from './check/provider';
export type {
  DocumentDeps,
  Editing,
  PhotoAccess,
  PhotoOpening,
  PhotoView,
  RecentWork,
  RecentWorks,
  RecipeBook,
  SavedRecipe,
  Taken,
  UndoHistory,
  WindowPorts,
} from './document/deps';
export { createDocumentProvider } from './document/provider';
export { createFilesProvider, type FilesDeps } from './files/provider';
export { DIRECTOR_INSTRUCTIONS, LISTED_TOOLS } from './instructions';
export {
  createModelsProvider,
  type ModelItemView,
  type ModelsDeps,
} from './models/provider';
export {
  createRenderProvider,
  DEFAULT_SIZE,
  type ExportedFile,
  type RenderDeps,
  type RenderedPhoto,
} from './render/provider';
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
