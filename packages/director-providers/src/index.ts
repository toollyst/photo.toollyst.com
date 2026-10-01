// @photo/director-providers: what the Director serves
// (docs/ai-and-platform.md §5). Two providers: the document (the open
// photos, their layers, the tool catalogue and recipes to read, and every
// edit of @photo/engine-director as a tool) and rendering a photo to look
// at. Each is made from a small Deps type the window fills in, so none knows
// the store, the render worker or a model.

export type {
  DocumentDeps,
  PhotoView,
  SavedRecipe,
  Taken,
} from './document/deps';
export { createDocumentProvider } from './document/provider';
export {
  createRenderProvider,
  DEFAULT_SIZE,
  type RenderDeps,
  type RenderedPhoto,
} from './render/provider';
export { propInput, toolFields, toolInput } from './schema';
