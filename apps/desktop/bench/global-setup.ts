// Names the run before the workers start: they read it from the environment.
export default function globalSetup() {
  process.env.BENCH_RUN ??= new Date()
    .toISOString()
    .slice(0, 19)
    .replace(/[:T]/g, '-');
}
