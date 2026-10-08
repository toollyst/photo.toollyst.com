// Samples as the rest of the workspace sees it: whether the gallery is open,
// and where each built-in recipe is used. The gallery itself is a panel
// (widgets/samples-gallery).

export {
  loadSampleCatalog,
  openSampleProject,
  readSampleEntry,
  type SampleEntry,
} from './model/catalog';
export {
  closeSamples,
  leaveSamples,
  showSamples,
  useSamplesStore,
} from './model/store';
export {
  SAMPLE_SECTIONS,
  type SampleExample,
  type SampleSection,
  type SampleUse,
} from './model/uses';
