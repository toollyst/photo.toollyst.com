import {
  joinLensDatabases,
  type LensDatabase,
  nameWords,
  readLensDatabase,
} from '../../core/lens-database';
import { type ModelKeeping, sha256 } from '../../models/fetch';

/*
 * lensfun's lens database (CC BY-SA 3.0, the lensfun project and its
 * contributors) on jsDelivr at a fixed commit, each file checked against
 * its SHA-256: 56 files of about 80 KB each over the wire, one per kind of
 * camera and maker ("mil-sony", "slr-canon"). Loaded where it is asked
 * for (the window, finding a photo's lens), only the files a photo's
 * camera and lens name; kept for the session, and on the device where the
 * caller says how, so a lens is found with no network after.
 */

const BASE =
  'https://cdn.jsdelivr.net/gh/lensfun/lensfun@b98997f7f1c020d0fac3136c2abbf06126385971/data/db/';
/** What is kept of it is of this one. */
const VERSION = BASE.split('@')[1].slice(0, 8);

/** Where the database's files are kept on the device, those of an older version beside none of these. */
export const LENS_FOLDER = 'lenses/lensfun';
/** Where one of its files is kept. */
export const lensFilePath = (file: string) =>
  `${LENS_FOLDER}/${VERSION}/${file}.xml`;
/** What all of them take, in bytes. */
export const LENS_BYTES = 5_193_818;

/** Each file of the database, and its SHA-256. */
const FILES: Record<string, string> = {
  '6x6': 'ca13c2756b32d728675372695c072517a0e38af5eff2ecd3e17599dee7fc58b3',
  actioncams:
    '79a5da0322574b95690464444c9d9ba1da0e1f827da44fd6bff120a0ec10e4b4',
  'compact-canon':
    'bae47e4b3a0f8852641038ae2dcca5b28ed7965e65ca795fd676f9de857c4670',
  'compact-casio':
    'ab35433879c4574ef8f97cd4e3d114d7ff8db4e7279da9d502fc9e911b51ee27',
  'compact-fujifilm':
    '58af9ebef2410c428ae2c5d01003d2247330d47d918823e63522b4d897a997d1',
  'compact-kodak':
    '377018ccd74f58e966b37a11e5a8689be4268153bebece9f1f2a0dbfa8234845',
  'compact-konica-minolta':
    '832a7473951ab625e10c48af6cf60f89b57280016d45729e2584cf9e41ad3cc7',
  'compact-leica':
    '8e4676679377576dc19e7900ce86fc69b0248ea1d4538aa22ee1ee09431a3be3',
  'compact-nikon':
    '5393bdb8223e13d21b85818e96571e97c035470b49b0452dfcedc2e1ff512d3b',
  'compact-olympus':
    '7637d469ad54a02ebce9492a9aa9424a2ff1ec07b0398158076f762fdc08389b',
  'compact-panasonic':
    'f191fc2a5d49fb50c06f4c399ee8c1a83a05f93a0efaecd352ec5c1479b8e60b',
  'compact-pentax':
    '596fae3edaadcf2d90ae930fc1bec42597ca0b2bd11842e686e1b915f3736390',
  'compact-ricoh':
    '46df96ebc367d5170cb6b7dfc3742093f0ad946264518fc5488573ba052f29d7',
  'compact-samsung':
    '36e3a778046d56385c387d48474cd32a89a5da94d99e640b5ce716ce747f898d',
  'compact-sigma':
    '0ddc265e3e580da05dcd4664d1b9c2464838d74dd02519c826520950c8f1759e',
  'compact-sony':
    'be146388b4f6f7bf0d73394e20386ce6ccef3559ab39f1268ba3c14aaef03207',
  contax: '5eba12e6fd4913470afb6fe25fee47a263084b6cec830297273909872f47669a',
  generic: 'cd572d4110981546b2c4cd296c2ff16755b30063fa136d8b06ad2ca13ab4c59f',
  'mil-canon':
    '2de8e9467a6af6f83cc9da834d3d3b94d1aaf54519f60c68ac6bc02780a77516',
  'mil-fujifilm':
    '64586336153b948fe2325f6c46679149a4e3c114a70bee4bd1de88721cb4de72',
  'mil-hasselblad':
    '13e1fa55d36c2ed7d22964c21ce6c21d887bfe4506e840e425da1ce4157c3756',
  'mil-leica':
    'c691037e2e0743388473c2a0545e340462c412b7e3b57e451f4f9c89dde2388a',
  'mil-nikon':
    'dcae5ec2e505411a7f00b6b8dd03825e55620403b558b156be15e9ddfbeaf159',
  'mil-olympus':
    '989a3d88ef07a286efc2755df214792fdf71d60366932a1b369a77ad39cf2abb',
  'mil-panasonic':
    'eb5f01f33e65721f3900786d5970c7e220dd042aaa56968be33c009a358ff3c5',
  'mil-pentax':
    '675a94f52794868ad9f1d79e17b7128783c34b3db23e9eac346c5963812a16e5',
  'mil-samsung':
    '10130e9e125e0882a16fd3033cfed0175e9c14cb7d35e630cdb94736f27e5dc3',
  'mil-samyang':
    'ae3bf262f12facdc6f81b837cf6d36fdde2a930d2bfb0918d5abaa47fcfea3ab',
  'mil-sigma':
    '5f39b232efba5c208e5a98d8afe92cb2eee879213322d47827fcc6f0dc3a06f9',
  'mil-sony':
    'f9f7e5d7461ac58f76eb55dcc5b211f2e9a451402ddb4a9ecb12d1e4dc04f2b8',
  'mil-tamron':
    '64077167f06e25b1a9393eaefd8ceb9b288c7ad20b046c2d97c83fbca536b6b6',
  'mil-tokina':
    'addb27bd82b0d729644b9da1342f92401f63cc5945309ed17f38f4b7af1649e3',
  'mil-zeiss':
    'ef8a238904fc9ea6fdb6171863dfd70cd94814af19ecd8c31ee000ca1864589d',
  misc: '2000a347d9dc37d908ea5b56c760de5b2b4ab475857959ae2e901c31339b01bb',
  'om-system':
    'a53a627e6ba79fbabb0fa7552ce2b6e56e206425d2eaf0e8ccdb6b8c40c20755',
  'rf-leica':
    'f93636e1980ad308d1873cc3ac078cdc77c0d529d777cd45c5c8d0e4781981e3',
  'slr-canon':
    '5244e6df8f2522f829c57e2073313ce31a624e9ed9605310fe43613b9d588c99',
  'slr-hasselblad':
    '97602c467699904bf101179ea2fa24f05f3e1879250498a6ba306cd95a3b7a6b',
  'slr-konica-minolta':
    '5639ca94f121f609247c2c120b65830b3ef7784db6ecfa7e8eb3d29ff5046c1b',
  'slr-leica':
    'c5e74cb511712e99ed60a066e85c842fea58f693c5039c3819485619f5293d0e',
  'slr-nikon':
    '5e591e8b1032203cce4c822f1da3d49524a78e7d71c594ea5a4533f2e57aacdf',
  'slr-olympus':
    'f7693b6779edd8ed10d7dc23113669255bfa4987cea7db0e843f7f5f2bbbe615',
  'slr-panasonic':
    'cd79acb49d9ce5f2a4cecc572b3e117f03da380bed2dcbfd52327192d8ce2381',
  'slr-pentax':
    '93be1fe9263e06d7d69a8a6ae10cb52f23cad08ddc44f57f749e1ca288bc0c6e',
  'slr-ricoh':
    'c835798136a53535fdf4f81312ac9aad0ea3de3ef732c183d8cc4d2f432011d9',
  'slr-samsung':
    'dc0a29e424ff96e4316ddeb76126fa6f6c73a8836905a3e1f56f0c493826148f',
  'slr-samyang':
    'fb1585bea91f5f59e1fae8811dd76c92252ee5d52e3647df2aff4695048443b5',
  'slr-schneider':
    'de607cfe4ba6e7debc61e282ce39b72825c07601572e14af2bc9108ba67faf81',
  'slr-sigma':
    'f55f41c144fbb72e3c51d2dfef40e918930d37db1b4150bd02bd746406c036d2',
  'slr-soligor':
    '1aba0aab19bce87ea86175b6551cb5306a512eb54be1698b89991b86008f6a04',
  'slr-sony':
    'e5ca7f532afe23ff380bf2f9e5458f687bed603355d73a254d85c4e692942fdc',
  'slr-tamron':
    'c62090789cebe6bbb663111c6e97beeb1111852bb735088e29cf8782df4bab45',
  'slr-tokina':
    'b1213eda81a613bc3976340398c6b8ce8b7dc29423476fc565d5f8e5cf612ecf',
  'slr-ussr':
    '1fd6acc8a8f40373379bea2899ffd96fc34b22d9b044d0474dabd4c89af44efb',
  'slr-vivitar':
    'c5c67e3fe38e8fa19044acadc7730047690435f66aac563f55ffe04997a88111',
  'slr-zeiss':
    '49aa211a41fd5fe391d26af5fa65bdf9428d60863ffff15d3916fa1c520dc101',
};

/** Every file of the database. */
export const LENS_FILES = Object.keys(FILES);

/**
 * The files that may hold a camera's or lens's name: those of its maker
 * ("sony" names mil-sony, slr-sony and compact-sony), and the generic ones.
 */
export function lensFilesFor(text: string): string[] {
  const words = new Set(nameWords(text));
  return LENS_FILES.filter((file) => {
    // `slr-canon` is Canon's; `contax`, Contax's.
    const maker = file.includes('-') ? file.split('-').slice(1) : [file];
    return (
      file === 'generic' ||
      file === 'misc' ||
      maker.some((word) => words.has(word))
    );
  });
}

const held = new Map<string, Promise<LensDatabase>>();

/** The files being taken apart, one after another. */
let reading: Promise<unknown> = Promise.resolve();

/** Takes a file apart in a turn of its own: all of them at once would hold the window for most of a second. */
function takeApart(xml: string): Promise<LensDatabase> {
  const turn = reading.then(() => new Promise((next) => setTimeout(next, 0)));
  const read = turn.then(() => readLensDatabase(xml));
  reading = read.catch(() => {});
  return read;
}

/** A file's bytes as they should be: from the device, or downloaded and kept there. */
async function bytesOf(
  file: string,
  keeping?: ModelKeeping,
): Promise<Uint8Array> {
  const isIt = async (bytes: Uint8Array) =>
    (await sha256(bytes)) === FILES[file];
  const path = lensFilePath(file);
  const here = await keeping?.read(path).catch(() => null);
  if (here) {
    const bytes = new Uint8Array(await here.arrayBuffer());
    if (await isIt(bytes)) return bytes;
  }
  let response = await fetch(`${BASE}${file}.xml`);
  // Asked to come back later: all of the files at once can be more than is given in a moment.
  for (const wait of [500, 1500, 4000]) {
    if (response.status !== 429) break;
    await new Promise((next) => setTimeout(next, wait));
    response = await fetch(`${BASE}${file}.xml`);
  }
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!(await isIt(bytes))) {
    throw new Error(`${file} is not the file it should be.`);
  }
  // Not being kept stops nothing now.
  await keeping
    ?.write(path, new Blob([bytes as BlobPart]))
    .catch(() => undefined);
  return bytes;
}

function read(file: string, keeping?: ModelKeeping): Promise<LensDatabase> {
  let ready = held.get(file);
  if (!ready) {
    ready = bytesOf(file, keeping).then((bytes) =>
      takeApart(new TextDecoder().decode(bytes)),
    );
    // A failure is tried again next time.
    ready.catch(() => held.delete(file));
    held.set(file, ready);
  }
  return ready;
}

/** Gets every file the device hasn't kept, saying how many of them are there: whether all of them are. Throws when one doesn't come. */
export async function keepLensFiles(
  keeping: ModelKeeping,
  onProgress?: (there: number, all: number) => void,
): Promise<boolean> {
  const left = [...LENS_FILES];
  let there = 0;
  const one = async () => {
    for (let file = left.pop(); file; file = left.pop()) {
      await bytesOf(file, keeping);
      if (!(await keeping.size(lensFilePath(file)))) return;
      onProgress?.(++there, LENS_FILES.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, one));
  return there === LENS_FILES.length;
}

/**
 * The database's files (all of them when none are named), read and joined:
 * those that came, when some didn't; from `keeping`, and kept there, where
 * it is given. Throws when none did.
 */
export async function loadLensDatabase(
  files: readonly string[] = LENS_FILES,
  keeping?: ModelKeeping,
): Promise<LensDatabase> {
  const known = files.filter((file) => file in FILES);
  const results = await Promise.allSettled(
    known.map((file) => read(file, keeping)),
  );
  const came = results.flatMap((each) =>
    each.status === 'fulfilled' ? [each.value] : [],
  );
  if (known.length && !came.length) {
    throw new Error('The lens database did not load.');
  }
  return joinLensDatabases(came);
}
