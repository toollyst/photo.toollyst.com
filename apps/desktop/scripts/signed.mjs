// Whether electron-builder.yml signs every platform it packages: macOS
// with an identity (not `identity: null`), Windows (when it has a `win:`
// section) with signtool or Azure signing. Only such a build looks for
// updates: an unsigned one would install whatever a release says (RT-101).
// build-electron.mjs bakes the answer into the main process.

/** @param {string} config electron-builder.yml's text */
export function signedBuild(config) {
  const mac = !/^[ \t]+identity:[ \t]*null[ \t]*$/m.test(config);
  const packagesWindows = /^win:/m.test(config);
  const windows = /^[ \t]+(signtoolOptions|azureSignOptions):/m.test(config);
  return mac && (!packagesWindows || windows);
}
