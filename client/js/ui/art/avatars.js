/** Retratos desenhados em SVG a partir de uma receita: pele, cabelo, barba, óculos, roupa e fundo. */

const INK = '#1a1614';
const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (s) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
};

/** Camada atrás da cabeça e camada à frente. */
const HAIR = {
  bob: (c) => [`<path d="M60 92c-6-44 18-62 40-62s46 18 40 62l3 34c-10 8-20 8-26 4H83c-6 4-16 4-26-4Z" fill="${c}"/>`,
    `<path d="M65 88c0-26 14-42 38-42 20 0 33 14 32 40-10-4-22-12-28-24-8 14-24 22-42 26Z" fill="${c}"/>`],
  long: (c) => [`<path d="M58 96c-8-48 16-68 42-68s50 20 42 68c-2 26 8 42 14 58-14 12-34 12-44 4H88c-10 8-30 8-44-4 6-16 16-32 14-58Z" fill="${c}"/>`,
    `<path d="M65 92c-2-30 12-46 32-48 22-2 40 14 38 48-6-10-10-24-12-32-14 12-40 10-58 32Z" fill="${c}"/>`],
  bun: (c) => [`<circle cx="100" cy="27" r="17" fill="${c}"/><path d="M62 94c-6-40 14-58 38-58s44 18 38 58Z" fill="${c}"/>`,
    `<path d="M65 86c-1-26 14-42 35-42s36 16 35 42c-4-14-14-26-35-26S69 72 65 86Z" fill="${c}"/>`],
  short: (c) => ['', `<path d="M64 88c-6-30 8-50 38-50 26 0 40 18 34 50l-5-2c0-12-4-18-10-24-14 4-32 4-44-2-6 8-8 16-8 26Z" fill="${c}"/>`],
  slick: (c) => ['', `<path d="M64 88c-6-32 8-52 36-52s42 20 36 52l-4-2c1-16-6-28-18-31-14-3-32 0-40 10-4 6-6 14-6 21Z" fill="${c}"/><path d="M76 58c10-12 30-15 46-6M72 66c10-12 34-18 54-8" stroke="${shade(c, 1.500)}" stroke-width="1.500" fill="none" opacity=".6"/>`],
  curly: (c) => [`<g fill="${c}"><circle cx="66" cy="70" r="17"/><circle cx="134" cy="70" r="17"/><circle cx="60" cy="94" r="14"/><circle cx="140" cy="94" r="14"/><circle cx="76" cy="48" r="18"/><circle cx="124" cy="48" r="18"/><circle cx="100" cy="40" r="19"/></g>`,
    `<g fill="${c}"><circle cx="76" cy="60" r="12"/><circle cx="92" cy="54" r="13"/><circle cx="110" cy="54" r="13"/><circle cx="125" cy="61" r="12"/></g>`],
  afro: (c) => [`<path d="M100 14c36 0 58 26 56 58-1 24-16 40-28 44H72c-12-4-27-20-28-44-2-32 20-58 56-58Z" fill="${c}"/>`,
    `<path d="M66 82c0-22 14-32 34-32s34 10 34 32c-6-12-16-18-34-18s-28 6-34 18Z" fill="${c}"/>`],
  bald: () => ['', ''],
  fringe: (c) => ['', `<path d="M64 98c-6-14-4-26 2-32 2 8 3 18 2 32Zm72 0c6-14 4-26-2-32-2 8-3 18-2 32Z" fill="${c}"/>`],
  buzz: (c) => ['', `<path d="M65 80c-2-26 12-40 35-40s37 14 35 40c-6-14-16-20-35-20s-29 6-35 20Z" fill="${c}" opacity=".85"/>`],
  wavy: (c) => [`<path d="M56 100c-10-46 14-72 46-72s54 26 44 72c4 10 2 22-4 28-6-2-8-8-8-14H66c0 6-2 12-8 14-6-6-6-18-2-28Z" fill="${c}"/>`,
    `<path d="M65 88c-2-24 8-42 30-44 26-4 42 14 40 42-4-8-8-12-10-20-6 4-14 4-20-2-8 8-18 6-24 2-4 8-10 14-16 22Z" fill="${c}"/>`],
  ponytail: (c) => [`<path d="M126 44c26-2 38 20 32 48-2 14 2 26 8 36-20 0-32-14-32-40Z" fill="${c}"/><path d="M63 88c-4-36 14-52 37-52s41 16 37 52Z" fill="${c}"/>`,
    `<path d="M65 84c0-24 14-40 35-40s35 16 35 40c-6-16-18-22-26-24-14 2-36 8-44 24Z" fill="${c}"/>`],
  sidepart: (c) => ['', `<path d="M64 86c-8-34 12-52 36-50 26 0 42 18 36 50l-4-2c0-10-2-16-6-22-16 2-34-2-44-12-6 8-12 20-13 36Z" fill="${c}"/>`],
  surfer: (c) => [`<path d="M58 100c-8-48 14-68 42-68s50 20 42 68c2 14-2 24-10 28l-6-20H74l-6 20c-8-4-12-14-10-28Z" fill="${c}"/>`,
    `<path d="M65 92c-4-28 8-46 34-48 26 0 40 18 36 48-8-8-14-20-16-34-6 8-14 12-20 12 2-4 2-8 1-12-8 14-22 26-35 34Z" fill="${c}"/>`],
};

const BEARD = {
  none: () => '',
  full: (c) => `<path d="M66 98c0 28 14 46 34 46s34-18 34-46c-4 10-10 14-16 14-6-6-30-6-36 0-6 0-12-4-16-14Z" fill="${c}"/><path d="M88 117c6 3 18 3 24 0-4 6-20 6-24 0Z" fill="#8c3b34"/>`,
  moustache: (c) => `<path d="M100 109c-6-5-18-3-24 5 10 2 18 1 24-2 6 3 14 4 24 2-6-8-18-10-24-5Z" fill="${c}"/>`,
  goatee: (c) => `<path d="M88 124c4-3 20-3 24 0 0 12-6 18-12 18s-12-6-12-18Z" fill="${c}"/><path d="M86 111c8-4 20-4 28 0l-2 3c-6-3-18-3-24 0Z" fill="${c}"/>`,
  stubble: (c) => `<path d="M68 104c2 24 14 36 32 36s30-12 32-36c-4 8-10 10-16 9-8-4-24-4-32 0-6 1-12-1-16-9Z" fill="${c}" opacity=".28"/>`,
  whiskers: (c) => `<path d="M65 88c0 22 6 34 14 38 0-12-4-22-8-38Zm70 0c0 22-6 34-14 38 0-12 4-22 8-38Z" fill="${c}"/><path d="M100 109c-6-4-16-3-21 4 8 2 15 1 21-1 6 2 13 3 21 1-5-7-15-8-21-4Z" fill="${c}"/>`,
};

const GLASSES = {
  none: '',
  round: `<g fill="#fff" fill-opacity=".12" stroke="${INK}" stroke-width="2.600"><circle cx="85" cy="92" r="11.500"/><circle cx="115" cy="92" r="11.500"/></g><path d="M96.500 91c2-2 5-2 7 0M73.500 90l-9-3M126.500 90l9-3" stroke="${INK}" stroke-width="2.600" fill="none"/>`,
  square: `<g fill="#fff" fill-opacity=".1" stroke="#7d2f36" stroke-width="3"><rect x="72" y="83" width="24" height="17" rx="5"/><rect x="104" y="83" width="24" height="17" rx="5"/></g><path d="M96 89h8M72 88l-8-2M128 88l8-2" stroke="#7d2f36" stroke-width="3"/>`,
  shades: `<path d="M70 84h27l-1 9c-1 7-6 9-12 9s-12-3-13-10Zm60 0h-27l1 9c1 7 6 9 12 9s12-3 13-10Z" fill="#101413"/><path d="M64 85h72M75 87l8 0" stroke="#101413" stroke-width="3"/><path d="M76 88l9 0-6 8Z" fill="#fff" opacity=".22"/><path d="M109 88l9 0-6 8Z" fill="#fff" opacity=".22"/>`,
  gold: `<g fill="none" stroke="#c79a45" stroke-width="2"><path d="M73 86h23v7c0 6-5 9-11 9s-12-3-12-9ZM104 86h23v7c0 6-5 9-11 9s-12-3-12-9ZM96 88h8M73 88l-9-2M127 88l9-2"/></g>`,
};

const OUTFIT = {
  suit: (c, a) => `<path d="M28 204c1-36 28-48 56-54l16 14 16-14c28 6 55 18 56 54Z" fill="${c}"/><path d="M84 150l16 14 16-14 6 6-22 48-22-48Z" fill="#f2ecde"/><path d="M95 164h10l3 40H92Z" fill="${a}"/><path d="m84 150-10 10 12 18-6 5 20 21-14-46Zm32 0 10 10-12 18 6 5-20 21 14-46Z" fill="${shade(c, 0.720)}"/>`,
  turtle: (c) => `<path d="M28 204c2-34 28-46 56-52h32c28 6 54 18 56 52Z" fill="${c}"/><path d="M82 140c10 8 26 8 36 0l3 16c-12 8-30 8-42 0Z" fill="${shade(c, 1.250)}"/>`,
  dress: (c, a) => `<path d="M34 204c4-30 24-42 46-48l20 22 20-22c22 6 42 18 46 48Z" fill="${c}"/><g fill="${a}"><circle cx="84" cy="158" r="2.600"/><circle cx="91" cy="164" r="2.800"/><circle cx="100" cy="167" r="3.600"/><circle cx="109" cy="164" r="2.800"/><circle cx="116" cy="158" r="2.600"/></g>`,
  hoodie: (c, a) => `<path d="M26 204c0-34 26-46 54-52h40c28 6 54 18 54 52Z" fill="${c}"/><path d="M72 150c6 16 50 16 56 0l8 6c-6 24-66 24-72 0Z" fill="${shade(c, 0.720)}"/><path d="M90 170v20M110 170v20" stroke="${a}" stroke-width="3" stroke-linecap="round"/>`,
  shirt: (c, a) => `<path d="M28 204c1-36 28-48 56-54h32c28 6 55 18 56 54Z" fill="${c}"/><path d="m84 148 16 20-14 12-12-26Zm32 0-16 20 14 12 12-26Z" fill="${shade(c, 1.180)}"/><path d="M100 168v36" stroke="${shade(c, 0.700)}" stroke-width="2"/><g fill="${a}"><path d="M44 184c6-8 14-8 16 0-6 6-12 6-16 0Zm92-8c8-6 14-4 15 3-6 4-12 3-15-3Zm-6 22c8-6 14-4 15 3-6 4-12 3-15-3Zm-66-26c6-5 11-4 12 2-5 4-9 3-12-2Z"/></g>`,
  vest: (c, a) => `<path d="M28 204c1-36 28-48 56-54h32c28 6 55 18 56 54Z" fill="#e9e2d0"/><path d="M58 204c0-22 6-38 22-50l20 40 20-40c16 12 22 28 22 50Z" fill="${c}"/><path d="m86 152 14 8 14-8v14l-14-6-14 6Z" fill="${a}"/>`,
};

const HAT = {
  none: '',
  fedora: `<path d="M44 66c16-10 96-10 112 0 2 6-10 10-56 10S42 72 44 66Z" fill="#23282a"/><path d="M66 62c0-24 8-38 20-36 6 1 10 4 14 4s8-3 14-4c12-2 20 12 20 36-18 6-50 6-68 0Z" fill="#2d3436"/><path d="M66 60c20 6 48 6 68 0v-8c-20 6-48 6-68 0Z" fill="#8f2f38"/>`,
  tophat: `<path d="M48 62c16-8 88-8 104 0 1 6-12 9-52 9s-53-3-52-9Z" fill="#15191a"/><path d="M68 60 64 6c20-6 52-6 72 0l-4 54c-20 5-44 5-64 0Z" fill="#1f2527"/><path d="M67 48c20 6 46 6 66 0l-1 12c-20 5-44 5-64 0Z" fill="#5c3a78"/>`,
  cap: `<path d="M64 70c-2-26 14-38 36-38s38 12 36 38Z" fill="#157355"/><path d="M62 68c20-6 56-6 76 0 14 2 24 6 26 12-28-6-74-6-102-2Z" fill="#0c4f39"/>`,
};

/**
 * @typedef {{ skin: string, hair: keyof typeof HAIR, hairColor: string, beard?: keyof typeof BEARD,
 *   glasses?: keyof typeof GLASSES, hat?: keyof typeof HAT, outfit: keyof typeof OUTFIT, cloth: string,
 *   accent: string, bg: string, lips?: string, brow?: string, mood?: 'calm'|'smile'|'smirk'|'stern', aged?: boolean,
 *   earrings?: string, lashes?: boolean, flower?: string }} Recipe
 */

/** @type {Record<string, Recipe>} */
export const RECIPES = {
  helena: { skin: '#f0cfae', hair: 'bob', hairColor: '#3b2620', glasses: 'square', outfit: 'suit', cloth: '#31434a', accent: '#8f2f38', bg: '#c9b48a', lips: '#a8433f', mood: 'stern', lashes: true },
  viktor: { skin: '#f3d9c2', hair: 'slick', hairColor: '#b9b3a6', beard: 'goatee', glasses: 'gold', outfit: 'vest', cloth: '#3d3027', accent: '#6b2229', bg: '#5f7f78', mood: 'stern', aged: true },
  naomi: { skin: '#7a4a2f', hair: 'bun', hairColor: '#1c1512', outfit: 'turtle', cloth: '#0f5f49', accent: '#d9b566', bg: '#d8a24c', lips: '#7c2430', mood: 'calm', earrings: '#ecd08c', lashes: true },
  dante: { skin: '#d9a878', hair: 'short', hairColor: '#241a16', beard: 'stubble', outfit: 'hoodie', cloth: '#a5312f', accent: '#f1e8d6', bg: '#2d3b40', mood: 'smirk' },
  ivy: { skin: '#f1d3b0', hair: 'long', hairColor: '#17191f', outfit: 'turtle', cloth: '#4b2f63', accent: '#d9b566', bg: '#8f4a5e', lips: '#b3333f', mood: 'smirk', lashes: true },
  rafa: { skin: '#c99064', hair: 'slick', hairColor: '#1b1512', beard: 'moustache', outfit: 'suit', cloth: '#16181a', accent: '#c79a45', bg: '#b5462f', mood: 'smirk' },
  albuquerque: { skin: '#efcfb4', hair: 'fringe', hairColor: '#cfcabd', beard: 'whiskers', glasses: 'round', outfit: 'suit', cloth: '#4a4238', accent: '#2f4a42', bg: '#8d9a8c', mood: 'stern', aged: true },
  greta: { skin: '#f7e0cd', hair: 'bun', hairColor: '#d9c28d', glasses: 'round', outfit: 'turtle', cloth: '#7d8f8a', accent: '#e8e3d5', bg: '#355a63', lips: '#bb6a60', mood: 'calm', lashes: true, aged: true },
  otavio: { skin: '#b97f56', hair: 'sidepart', hairColor: '#7c7a74', beard: 'moustache', outfit: 'vest', cloth: '#2f4d55', accent: '#a37d33', bg: '#d1c2a0', mood: 'calm', aged: true },
  beto: { skin: '#e3b088', hair: 'bald', hairColor: '#3a2a20', beard: 'moustache', outfit: 'shirt', cloth: '#e0a63d', accent: '#a5312f', bg: '#287063', mood: 'smile' },
  marlene: { skin: '#e6b48f', hair: 'wavy', hairColor: '#8c2f27', outfit: 'dress', cloth: '#16181a', accent: '#f3ecd9', bg: '#b98b3c', lips: '#c22f35', mood: 'smile', earrings: '#f3ecd9', lashes: true, flower: '#d8494a' },
  kiko: { skin: '#d8a06d', hair: 'surfer', hairColor: '#d1a34f', beard: 'stubble', outfit: 'shirt', cloth: '#1d6a86', accent: '#f1e1b4', bg: '#e2c48c', mood: 'smile' },
  yara: { skin: '#9a5f3c', hair: 'afro', hairColor: '#231813', glasses: 'round', outfit: 'suit', cloth: '#ddd5c2', accent: '#0f5f49', bg: '#3f6f64', lips: '#8c2f3a', mood: 'calm', earrings: '#c79a45', lashes: true },
  elias: { skin: '#f0d2b6', hair: 'curly', hairColor: '#5a4030', beard: 'full', outfit: 'turtle', cloth: '#22282b', accent: '#e8e3d5', bg: '#a9b7ae', mood: 'calm' },
  sofia: { skin: '#eec7a2', hair: 'ponytail', hairColor: '#4b2c1f', outfit: 'suit', cloth: '#7a2433', accent: '#ecd08c', bg: '#cdb99a', lips: '#ab3a41', mood: 'smirk', earrings: '#ecd08c', lashes: true },
  baltazar: { skin: '#ecc9a4', hair: 'short', hairColor: '#15161a', beard: 'goatee', hat: 'tophat', outfit: 'suit', cloth: '#1f1a2a', accent: '#c79a45', bg: '#5c3a78', mood: 'smirk' },
  lola: { skin: '#c98d62', hair: 'bun', hairColor: '#17110f', outfit: 'dress', cloth: '#b3262e', accent: '#ecd08c', bg: '#22313a', lips: '#c22f35', mood: 'smirk', earrings: '#ecd08c', lashes: true, flower: '#d8494a' },
  nico: { skin: '#dfae82', hair: 'wavy', hairColor: '#6b5a48', beard: 'stubble', hat: 'fedora', glasses: 'gold', outfit: 'vest', cloth: '#4a3a5c', accent: '#8f2f38', bg: '#97a08a', mood: 'calm' },
  // Retratos disponíveis para o jogador
  j1: { skin: '#e6b991', hair: 'short', hairColor: '#2c201a', outfit: 'suit', cloth: '#1f2b2e', accent: '#0f5f49', bg: '#c79a45', mood: 'calm' },
  j2: { skin: '#f0cdae', hair: 'long', hairColor: '#6a3b22', outfit: 'suit', cloth: '#0f5f49', accent: '#ecd08c', bg: '#d8cdb4', lips: '#b24a48', mood: 'smirk', lashes: true, earrings: '#ecd08c' },
  j3: { skin: '#8a5636', hair: 'buzz', hairColor: '#17110f', beard: 'goatee', outfit: 'hoodie', cloth: '#2c3336', accent: '#d9b566', bg: '#157355', mood: 'smirk' },
  j4: { skin: '#a5683f', hair: 'curly', hairColor: '#2a1a14', outfit: 'dress', cloth: '#d6ab52', accent: '#f3ecd9', bg: '#33474c', lips: '#a13038', mood: 'smile', lashes: true, earrings: '#f3ecd9' },
  j5: { skin: '#f3d6bc', hair: 'sidepart', hairColor: '#a5682f', beard: 'full', outfit: 'shirt', cloth: '#6b2a34', accent: '#d9b566', bg: '#7f938a', mood: 'calm' },
  j6: { skin: '#efc9a0', hair: 'bob', hairColor: '#15171c', glasses: 'shades', outfit: 'turtle', cloth: '#191d1f', accent: '#d9b566', bg: '#a8353b', lips: '#b3333f', mood: 'stern' },
  j7: { skin: '#dba87c', hair: 'slick', hairColor: '#d8d3c6', beard: 'stubble', glasses: 'shades', outfit: 'suit', cloth: '#e6dfcd', accent: '#1d6a86', bg: '#274b56', mood: 'smirk', aged: true },
  j8: { skin: '#c78a5c', hair: 'buzz', hairColor: '#2a1c15', hat: 'cap', outfit: 'hoodie', cloth: '#d9d2bf', accent: '#0f5f49', bg: '#bf6230', mood: 'smile' },
};

export { PLAYER_AVATARS } from '../../../../shared/online/protocol.js';

const MOUTH = {
  calm: (c) => `<path d="M90 121c6 2 14 2 20 0" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  smile: (c) => `<path d="M86 117c6 10 22 10 28 0-8 2-20 2-28 0Z" fill="#fff" stroke="${c}" stroke-width="2.600" stroke-linejoin="round"/>`,
  smirk: (c) => `<path d="M90 121c8 2 16 0 21-6" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  stern: (c) => `<path d="M90 121h20" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
};

let clip = 0;

/** @param {string} id chave de RECIPES */
export function avatar(id) {
  const r = RECIPES[id] || RECIPES.j1;
  const dark = shade(r.skin, 0.800), line = shade(r.skin, 0.580);
  const [back, front] = HAIR[r.hair](r.hairColor);
  const key = `retrato-${clip++}`;
  const brow = r.brow || (r.hair === 'bald' || r.aged ? shade(r.hairColor, 0.850) : shade(r.hairColor, 0.900));
  const stern = r.mood === 'stern' ? 2 : 0;
  const lip = r.lips || shade(r.skin, 0.560);
  const eye = (x, d) => `<path d="M${x - 7} 93c3-5 11-5 14 0-3 4-11 4-14 0Z" fill="#fdfaf2"/><circle cx="${x + d * 0.500}" cy="92.500" r="3.400" fill="#2a1d17"/><circle cx="${x + d * 0.500 - 1}" cy="91.300" r="1" fill="#fff"/><path d="M${x - 8} 93c3-6 13-6 16 0" stroke="${INK}" stroke-width="${r.lashes ? 2.600 : 1.800}" fill="none" stroke-linecap="round"/>${r.lashes ? `<path d="M${x + d * 8} 92l${d * 3}-3" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>` : ''}`;
  return `<svg class="retrato" viewBox="22 12 156 156" aria-hidden="true"><defs><clipPath id="${key}"><circle cx="100" cy="90" r="78"/></clipPath></defs><g clip-path="url(#${key})">
    <rect width="200" height="200" fill="${r.bg}"/><path d="M0 0h200L0 170Z" fill="#fff" opacity=".1"/><ellipse cx="118" cy="196" rx="92" ry="52" fill="#000" opacity=".14"/>
    ${back}
    <path d="M85 122h30v28c0 10-30 10-30 0Z" fill="${dark}"/>
    ${OUTFIT[r.outfit](r.cloth, r.accent)}
    ${r.outfit === 'dress' ? `<path d="M80 156c6-3 7-8 5-14h30c-2 6-1 11 5 14l-20 22Z" fill="${r.skin}"/><path d="M85 142h30c-4 10-22 12-30 4Z" fill="${dark}"/><g fill="${r.accent}"><circle cx="85" cy="159" r="2.600"/><circle cx="92" cy="165" r="2.800"/><circle cx="100" cy="168" r="3.600"/><circle cx="108" cy="165" r="2.800"/><circle cx="115" cy="159" r="2.600"/></g>` : ''}
    <ellipse cx="65.500" cy="96" rx="6" ry="9" fill="${r.skin}"/><ellipse cx="134.500" cy="96" rx="6" ry="9" fill="${dark}"/>
    ${r.earrings ? `<circle cx="65" cy="109" r="3.600" fill="${r.earrings}"/><circle cx="135" cy="109" r="3.600" fill="${r.earrings}"/>` : ''}
    <path d="M66 86c0-26 14-40 34-40s34 14 34 40c0 32-14 56-34 56S66 118 66 86Z" fill="${r.skin}"/>
    <path d="M104 46c18 1 30 15 30 40 0 32-14 56-34 56 16-10 22-30 20-52-1-16-6-32-16-44Z" fill="${dark}" opacity=".5"/>
    ${r.aged ? `<path d="M78 72c10-3 34-3 44 0M82 65c10-2 26-2 36 0M76 106c1 5 3 9 6 12M124 106c-1 5-3 9-6 12" stroke="${line}" stroke-width="1.500" fill="none" opacity=".6" stroke-linecap="round"/>` : ''}
    ${r.lashes ? `<ellipse cx="80" cy="106" rx="7" ry="4" fill="#d4574e" opacity=".16"/><ellipse cx="121" cy="106" rx="7" ry="4" fill="#d4574e" opacity=".16"/>` : ''}
    ${eye(85, -1)}${eye(115, 1)}
    <path d="M75 ${82 - stern}c5-${4 - stern} 13-${4 - stern} 19 ${stern}M125 ${82 - stern}c-5-${4 - stern}-13-${4 - stern}-19 ${stern}" stroke="${brow}" stroke-width="${r.lashes ? 2.800 : 4.200}" fill="none" stroke-linecap="round"/>
    <path d="M100 94c-1 5-4 9-5 12 2 3 7 3 10 1" stroke="${line}" stroke-width="2.200" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    ${MOUTH[r.mood || 'calm'](lip)}${r.lips && r.mood !== 'smile' ? `<path d="M91 121c4-4 7-3 9-1 2-2 5-3 9 1-4 6-14 6-18 0Z" fill="${lip}"/>` : ''}
    ${BEARD[r.beard || 'none'](r.hair === 'bald' ? '#3a2a20' : r.hairColor)}
    ${front}
    ${GLASSES[r.glasses || 'none']}
    ${HAT[r.hat || 'none']}
    ${r.flower ? `<g transform="translate(134 58)" fill="${r.flower}"><circle r="7" cx="0" cy="-7"/><circle r="7" cx="7" cy="-1"/><circle r="7" cx="4" cy="7"/><circle r="7" cx="-5" cy="7"/><circle r="7" cx="-7" cy="-2"/><circle r="4" fill="#ecd08c"/></g>` : ''}
  </g></svg>`;
}
