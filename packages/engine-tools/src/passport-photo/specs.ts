/*
 * ID photo rules as data: each document's print size, its pixels at
 * 300 dpi (the resolution photo labs print at), and what its government
 * says about the head and the background. Every number here was read on the
 * government's own page (`source`, checked 2026-10-09); what a page does
 * not say is left out (null) rather than guessed.
 */

export type IdPhotoSpec = {
  /** Stored in the passport photo step's values; kept as it was for older photos. */
  id: string;
  /** "<print size> · <document>": the size alone is the part before " · ". */
  label: string;
  unit: 'mm' | 'in';
  /** The print, in `unit`. */
  width: number;
  height: number;
  /** The print at 300 dpi. */
  pixels: { width: number; height: number };
  /**
   * From the chin to the crown (the top of the head, hair left out), in
   * `unit`: the least and the most. Null when the rules give none.
   */
  head: readonly [number, number] | null;
  /** The background the rules ask for; null when they only ask for a plain, light one. */
  background: string | null;
  /** Whether the rules reject a photo whose background was removed or replaced by editing. */
  noEdits: boolean;
  /** The largest file an online application takes, in KB, when the rules give one. */
  maxKB?: number;
  /** Where the numbers were checked. */
  source: string;
};

export const ID_PHOTO_SPECS: readonly IdPhotoSpec[] = [
  {
    // 외교부 여권안내: 3.5 × 4.5 cm, 머리(정수리부터 턱까지, 머리카락 제외)
    // 3.2–3.6 cm, 흰색 배경, 배경을 지우거나 합성한 사진은 불가; online
    // 413 × 531 px, JPG, 500 KB 이하.
    id: '35x45',
    label: '35 × 45 mm · Korea passport',
    unit: 'mm',
    width: 35,
    height: 45,
    pixels: { width: 413, height: 531 },
    head: [32, 36],
    background: '#ffffff',
    noEdits: true,
    maxKB: 500,
    source: 'https://www.passport.go.kr/home/kor/contents.do?menuPos=32',
  },
  {
    // A Korean provincial government's standard: "사진 반명함 크기(30 X 40mm)".
    // No head size or background is set for it.
    id: '30x40',
    label: '3 × 4 cm · Korea résumé',
    unit: 'mm',
    width: 30,
    height: 40,
    pixels: { width: 354, height: 472 },
    head: null,
    background: null,
    noEdits: false,
    source:
      'https://www.chungnam.go.kr/cnci/application_system/businesscardC.do',
  },
  {
    // travel.state.gov: 2 × 2 in, head 1–1 3/8 in from the bottom of the
    // chin to the top of the head, white or off-white, not changed with
    // software, apps, filters or AI.
    id: '2x2in',
    label: '2 × 2 in · US passport',
    unit: 'in',
    width: 2,
    height: 2,
    pixels: { width: 600, height: 600 },
    head: [1, 1.375],
    background: '#ffffff',
    noEdits: true,
    source:
      'https://travel.state.gov/content/travel/en/passports/how-apply/photos.html',
  },
  {
    // 外務省 (as the Osaka passport centre quotes it): 45 × 35 mm, 頭頂から
    // あごまで 34 ± 2 mm, 背景なし (白色を推奨), 修正したものは不可.
    id: 'jp-35x45',
    label: '35 × 45 mm · Japan passport',
    unit: 'mm',
    width: 35,
    height: 45,
    pixels: { width: 413, height: 531 },
    head: [32, 36],
    background: '#ffffff',
    noEdits: true,
    source: 'https://www.pref.osaka.lg.jp/passport/top/shashin.html',
  },
  {
    // service-public.fr: 3,5 × 4,5 cm, visage 3,2–3,6 cm du bas du menton
    // au sommet du crâne (hors cheveux), fond uni clair (bleu ou gris
    // clair), le fond blanc est interdit.
    id: 'fr-35x45',
    label: '35 × 45 mm · France ID, passport',
    unit: 'mm',
    width: 35,
    height: 45,
    pixels: { width: 413, height: 531 },
    head: [32, 36],
    background: '#e4e6e9',
    noEdits: false,
    source: 'https://www.service-public.fr/particuliers/vosdroits/F10619',
  },
  {
    // A Chinese consulate's visa page: 48 × 33 mm, head 28–33 mm high,
    // white background.
    id: '33x48',
    label: '33 × 48 mm · China visa',
    unit: 'mm',
    width: 33,
    height: 48,
    pixels: { width: 390, height: 567 },
    head: [28, 33],
    background: '#ffffff',
    noEdits: false,
    source:
      'https://losangeles.china-consulate.gov.cn/eng/visa/chinavisa/201611/t20161122_5421687.htm',
  },
  {
    // canada.ca: 50 × 70 mm, face 31–36 mm from chin to crown, plain white
    // or light-coloured background, not altered or edited in any way.
    id: '50x70',
    label: '50 × 70 mm · Canada passport',
    unit: 'mm',
    width: 50,
    height: 70,
    pixels: { width: 591, height: 827 },
    head: [31, 36],
    background: '#ffffff',
    noEdits: true,
    source:
      'https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-passports/photos.html',
  },
];

/** A document's rules by id; the first (Korea passport) for one not known. */
export const idPhotoSpec = (id: unknown): IdPhotoSpec =>
  ID_PHOTO_SPECS.find((spec) => spec.id === id) ?? ID_PHOTO_SPECS[0];
