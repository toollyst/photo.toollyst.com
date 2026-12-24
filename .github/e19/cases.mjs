// The cases timed alone (E-19), a file each into the folder given.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const at = { width: 6000, height: 4000 };
const files = {
  // Against each other: high contrast, and the longest submit.
  'both.cases': [
    { name: 'salt r5', picture: 'salt', radius: 5, submits: false },
    { name: 'salt r40', picture: 'salt', radius: 40, submits: false },
    { name: 'photo r2', picture: 'photo', radius: 2 },
    { name: 'photo r40', picture: 'photo', radius: 40 },
  ],
  'after.cases': [
    ...[12, 40].map((radius) => ({
      name: `photo r${radius}`,
      picture: 'photo',
      radius,
    })),
    ...['one', 'tiles', 'sky'].flatMap((picture) =>
      [12, 40].map((radius) => ({
        name: `${picture} r${radius}`,
        picture,
        radius,
      })),
    ),
  ],
};
for (const radius of [2, 5, 12, 15, 40]) {
  files[`first-${radius}.cases`] = [
    { name: `first r${radius}`, first: true, picture: 'photo', radius },
  ];
}
for (const [name, cases] of Object.entries(files)) {
  writeFileSync(
    join(process.argv[2], name),
    JSON.stringify(cases.map((each) => ({ ...each, ...at }))),
  );
}
