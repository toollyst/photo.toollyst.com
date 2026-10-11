// The samples: where they come from (the distribution registers a source)
// and their list on the assets CDN.

export {
  loadSampleCatalog,
  readSampleEntry,
  type SampleEntry,
} from './model/catalog';
export {
  cdnSampleSource,
  emptySampleSource,
  findSample,
  registerSampleSource,
  type Sample,
  type SampleSource,
  sampleSource,
} from './model/source';
