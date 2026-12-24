import {
  apertureBlur,
  irisRows,
} from '../../../packages/engine/src/filters/aperture';
import {
  flowField,
  pathBlur,
} from '../../../packages/engine/src/filters/path-blur';

Object.assign(globalThis, {
  api: { apertureBlur, irisRows, flowField, pathBlur },
});
