// Sums the run up once every task is over, and prints the table.
import { resultsFolder, summarize } from './report';

export default function globalTeardown() {
  const folder = resultsFolder();
  const summed = summarize(folder);
  if (!summed) return;
  console.log(`\n${summed.markdown}\n\nResults: ${folder}\n`);
}
