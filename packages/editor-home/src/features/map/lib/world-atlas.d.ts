// Told here, not read from half a megabyte of numbers each time types are checked.
declare module 'world-atlas/land-50m.json' {
  const topology: {
    transform: { scale: [number, number]; translate: [number, number] };
    arcs: number[][][];
    objects: { land: { geometries: { arcs: number[][][] }[] } };
  };
  export default topology;
}
