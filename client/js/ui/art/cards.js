/** Arte original das cartas em SVG: índices, naipes, figuras e versos. */
import { rankLabel, rankOf, suitOf, cardSpoken } from '../../../../shared/core/cards.js';

const SUIT_IDS = ['c', 'd', 'h', 's'];

const SUIT_PATHS = {
  h: '<path d="M50 92C22 66 6 48 6 30 6 15 17 7 28 7c10 0 18 6 22 16C54 13 62 7 72 7c11 0 22 8 22 23 0 18-16 36-44 62Z"/>',
  d: '<path d="M50 3c8 17 22 34 38 47-16 13-30 30-38 47-8-17-22-34-38-47C28 37 42 20 50 3Z"/>',
  s: '<path d="M50 3c6 17 44 39 44 62 0 14-11 22-21 22-9 0-16-5-20-12 1 10 5 18 13 22H34c8-4 12-12 13-22-4 7-11 12-20 12C17 87 6 79 6 65 6 42 44 20 50 3Z"/>',
  c: '<path d="M50 4a21 21 0 0 1 17 33 21 21 0 1 1-13 38c1 10 4 18 12 22H34c8-4 11-12 12-22a21 21 0 1 1-13-38A21 21 0 0 1 50 4Z"/>',
};

const INK = '#15191b', GOLD = '#c79a45', GOLD_LIGHT = '#ecd08c', IVORY = '#fbf7ec', SKIN = '#f4dfc0', EMERALD = '#0e5a45';

/** Uma metade de cada figura; a outra é a mesma, girada. Coordenadas do quadro: x 35–215, y 28–175. */
const COURT = {
  K: `
    <path d="M35 175v-22c18-26 50-38 90-38s72 12 90 38v22Z" fill="currentColor"/>
    <path d="M35 175v-9c20-24 50-35 90-35s70 11 90 35v9Z" fill="${EMERALD}"/>
    <path d="M52 175 82 126M74 175l24-52M198 175l-30-49M176 175l-24-52" stroke="${GOLD}" stroke-width="4"/>
    <path d="M101 175V128h48v47Z" fill="${GOLD_LIGHT}" stroke="${INK}" stroke-width="2.5"/>
    <path d="M113 175v-40M125 175v-40M137 175v-40" stroke="${INK}" stroke-width="1.6"/>
    <path d="M78 122c8 24 86 24 94 0l-9-13H87Z" fill="${IVORY}" stroke="${INK}" stroke-width="2.5"/>
    <path d="m92 121 2 6m12-1 1 6m12-5v6m13-6v6m13-7-1 6m13-10-2 6" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
    <path d="M96 72c-15 3-18 24-11 42 9-1 14-10 14-24Zm58 0c15 3 18 24 11 42-9-1-14-10-14-24Z" fill="${INK}"/>
    <rect x="97" y="62" width="56" height="60" rx="27" fill="${SKIN}" stroke="${INK}" stroke-width="2.5"/>
    <path d="M125 62c18 0 28 12 28 28v6c0 14-10 26-28 26Z" fill="#000" opacity=".07"/>
    <path d="M97 92c0 26 12 44 28 46 16-2 28-20 28-46-8 9-18 11-28 8-10 3-20 1-28-8Z" fill="${INK}"/>
    <path d="M125 100c-7-6-18-4-22 3 9 4 17 3 22-1 5 4 13 5 22 1-4-7-15-9-22-3Z" fill="${GOLD}"/>
    <path d="M119 109h12" stroke="#a33" stroke-width="3" stroke-linecap="round"/>
    <path d="M107 80c4-4 9-4 12-1M131 79c3-3 8-3 12 1" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="113.5" cy="85.500" r="2.500" fill="${INK}"/><circle cx="136.500" cy="85.500" r="2.500" fill="${INK}"/>
    <path d="M125 84l-4 12h7" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M94 74 84 38l21 15 20-22 20 22 21-15-10 36Z" fill="${GOLD_LIGHT}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M94 74l-2.500-8h67L156 74Z" fill="currentColor" stroke="${INK}" stroke-width="2"/>
    <circle cx="84" cy="37" r="4.500" fill="${IVORY}" stroke="${INK}" stroke-width="2"/><circle cx="125" cy="31" r="5" fill="currentColor" stroke="${INK}" stroke-width="2"/><circle cx="166" cy="37" r="4.500" fill="${IVORY}" stroke="${INK}" stroke-width="2"/>
    <path d="M193 36l5 9v78h-10V45Z" fill="#dfe5e4" stroke="${INK}" stroke-width="2.200"/><path d="M193 46v74" stroke="${INK}" stroke-width="1.200"/>
    <path d="M178 121h30v7h-30Z" fill="${GOLD}" stroke="${INK}" stroke-width="2.200"/><path d="M189 128h8v17h-8Z" fill="${INK}"/>
    <circle cx="193" cy="136" r="9" fill="${SKIN}" stroke="${INK}" stroke-width="2.200"/>`,
  Q: `
    <path d="M35 175v-16c20-26 52-40 90-40s70 14 90 40v16Z" fill="currentColor"/>
    <path d="M35 175v-5c12-16 28-28 48-35l24 40Zm180 0v-5c-12-16-28-28-48-35l-24 40Z" fill="${INK}"/>
    <path d="M44 175c8-12 20-22 36-29M206 175c-8-12-20-22-36-29" stroke="${GOLD}" stroke-width="3.500" fill="none"/>
    <path d="M91 60c-22 8-26 34-22 54 2 14-6 20-10 28 20 4 38-6 42-22Zm68 0c22 8 26 34 22 54-2 14 6 20 10 28-20 4-38-6-42-22Z" fill="${GOLD}" stroke="${INK}" stroke-width="2.500"/>
    <path d="M80 76c-6 14-4 30-2 42M170 76c6 14 4 30 2 42" stroke="${INK}" stroke-width="1.600" fill="none"/>
    <path d="M114 112h22v16l14 10-25 37-25-37 14-10Z" fill="${SKIN}" stroke="${INK}" stroke-width="2.200" stroke-linejoin="round"/>
    <path d="M100 138l25 37 25-37" fill="none" stroke="${GOLD_LIGHT}" stroke-width="5"/>
    <path d="M104 133c8 10 34 10 42 0" fill="none" stroke="${INK}" stroke-width="1.500"/>
    <circle cx="112" cy="138.500" r="2.600" fill="${IVORY}" stroke="${INK}"/><circle cx="125" cy="141.500" r="4" fill="currentColor" stroke="${INK}" stroke-width="1.500"/><circle cx="138" cy="138.500" r="2.600" fill="${IVORY}" stroke="${INK}"/>
    <path d="M98 78c0-20 11-30 27-30s27 10 27 30c0 22-12 42-27 42S98 100 98 78Z" fill="${SKIN}" stroke="${INK}" stroke-width="2.500"/>
    <path d="M125 48c16 0 27 10 27 30 0 22-12 42-27 42Z" fill="#000" opacity=".06"/>
    <path d="M97 82c-2-26 12-37 28-37s30 11 28 37c-6-14-16-22-28-24-12 2-22 10-28 24Z" fill="${GOLD}" stroke="${INK}" stroke-width="2.200"/>
    <path d="M106 80c4-4 9-4 12-2M132 78c3-2 8-2 12 2" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    <path d="M107 86c4-3 8-3 11 0-3 2.500-8 2.500-11 0Zm25 0c3-3 7-3 11 0-3 2.500-8 2.500-11 0Z" fill="${INK}"/>
    <path d="M125 86l-3 11h5" fill="none" stroke="${INK}" stroke-width="1.600" stroke-linejoin="round"/>
    <path d="M118 104c3-3 5-3 7-1 2-2 4-2 7 1-3 5-11 5-14 0Z" fill="#b3262e"/>
    <path d="M97 58c-2-10-2-16 1-22l10 10 8-15 9 13 9-13 8 15 10-10c3 6 3 12 1 22-16-9-40-9-56 0Z" fill="${GOLD_LIGHT}" stroke="${INK}" stroke-width="2.500" stroke-linejoin="round"/>
    <circle cx="116" cy="31" r="3.600" fill="${IVORY}" stroke="${INK}" stroke-width="1.800"/><circle cx="134" cy="31" r="3.600" fill="${IVORY}" stroke="${INK}" stroke-width="1.800"/><circle cx="125" cy="49" r="3.600" fill="currentColor" stroke="${INK}" stroke-width="1.500"/>
    <path d="M194 156c2-26 0-44-3-62" fill="none" stroke="${EMERALD}" stroke-width="4"/><path d="M193 122c8-8 14-8 18-6-3 8-10 11-18 6Zm-1 14c-8-7-14-6-18-3 4 7 11 9 18 3Z" fill="${EMERALD}" stroke="${INK}" stroke-width="1.500"/>
    <g fill="currentColor" stroke="${INK}" stroke-width="1.800"><circle cx="190" cy="66" r="9"/><circle cx="178" cy="75" r="9"/><circle cx="202" cy="75" r="9"/><circle cx="183" cy="89" r="9"/><circle cx="198" cy="89" r="9"/></g><circle cx="190.500" cy="79" r="6.500" fill="${GOLD_LIGHT}" stroke="${INK}" stroke-width="1.800"/>
    <circle cx="194" cy="149" r="8.500" fill="${SKIN}" stroke="${INK}" stroke-width="2.200"/>`,
  J: `
    <path d="M35 175v-20c20-22 50-34 90-34s70 12 90 34v20Z" fill="${INK}"/>
    <path d="M62 137h22v38H62Zm104 0h22v38h-22Z" fill="currentColor"/>
    <path d="M35 175v-14c4-5 9-10 15-14v28Zm180 0v-14c-4-5-9-10-15-14v28Z" fill="${GOLD}"/>
    <path d="M104 126h42l-6 49h-30Z" fill="${EMERALD}" stroke="${INK}" stroke-width="2"/>
    <circle cx="125" cy="146" r="4" fill="${GOLD_LIGHT}"/><circle cx="125" cy="161" r="4" fill="${GOLD_LIGHT}"/>
    <path d="M82 124c4-10 12-12 18-6 5-8 15-8 19-1 3-5 9-5 12 0 4-7 14-7 19 1 6-6 14-4 18 6-12 12-74 12-86 0Z" fill="${IVORY}" stroke="${INK}" stroke-width="2.300"/>
    <path d="M100 128v-8m17 11v-10m16 10v-10m17 7v-8" stroke="${INK}" stroke-width="1.500"/>
    <path d="M94 68c-14 6-14 32-8 46 6 5 14 3 17-4V72Zm62 0c14 6 14 32 8 46-6 5-14 3-17-4V72Z" fill="${GOLD}" stroke="${INK}" stroke-width="2.300"/>
    <path d="M99 76c0-16 11-24 26-24s26 8 26 24c0 24-12 42-26 42S99 100 99 76Z" fill="${SKIN}" stroke="${INK}" stroke-width="2.500"/>
    <path d="M125 52c15 0 26 8 26 24 0 24-12 42-26 42Z" fill="#000" opacity=".06"/>
    <path d="M106 79c4-3 9-3 12-1M132 78c3-2 8-2 12 1" fill="none" stroke="${INK}" stroke-width="2.600" stroke-linecap="round"/>
    <circle cx="113" cy="85" r="2.500" fill="${INK}"/><circle cx="137" cy="85" r="2.500" fill="${INK}"/>
    <path d="M125 83l-4 12h6" fill="none" stroke="${INK}" stroke-width="1.700" stroke-linejoin="round"/>
    <path d="M117 104c5 3 11 3 16-1" fill="none" stroke="#a33" stroke-width="2.600" stroke-linecap="round"/>
    <path d="M88 66c-6-18 12-32 40-32 26 0 40 12 36 30-20-8-54-8-76 2Z" fill="currentColor" stroke="${INK}" stroke-width="2.500"/>
    <path d="M88 70c18-12 56-13 76-4l-1 8c-20-8-54-7-73 4Z" fill="${GOLD_LIGHT}" stroke="${INK}" stroke-width="2.200" stroke-linejoin="round"/>
    <path d="M150 42c10-14 30-16 44-6-10 0-14 4-18 8 6-1 10 0 14 3-14 2-28 6-38 4Z" fill="${IVORY}" stroke="${INK}" stroke-width="2.200" stroke-linejoin="round"/><path d="M154 47c10-6 20-9 32-10" stroke="${INK}" stroke-width="1.300" fill="none"/>
    <path d="M193 72v92" stroke="${INK}" stroke-width="8"/><path d="M193 72v92" stroke="${GOLD}" stroke-width="4"/>
    <path d="m193 50 8 20-8 8-8-8Z" fill="#dfe5e4" stroke="${INK}" stroke-width="2.200" stroke-linejoin="round"/><path d="M178 80c6 6 24 6 30 0v12c-8-4-22-4-30 0Z" fill="#dfe5e4" stroke="${INK}" stroke-width="2.200"/>
    <circle cx="193" cy="140" r="9" fill="${SKIN}" stroke="${INK}" stroke-width="2.200"/>`,
};

const L = 78, M = 125, R = 172;
const PIPS = {
  2: [[M, 74], [M, 276]],
  3: [[M, 74], [M, 175], [M, 276]],
  4: [[L, 74], [R, 74], [L, 276], [R, 276]],
  5: [[L, 74], [R, 74], [M, 175], [L, 276], [R, 276]],
  6: [[L, 74], [R, 74], [L, 175], [R, 175], [L, 276], [R, 276]],
  7: [[L, 74], [R, 74], [M, 124], [L, 175], [R, 175], [L, 276], [R, 276]],
  8: [[L, 74], [R, 74], [M, 124], [L, 175], [R, 175], [M, 226], [L, 276], [R, 276]],
  9: [[L, 74], [R, 74], [L, 141], [R, 141], [M, 175], [L, 209], [R, 209], [L, 276], [R, 276]],
  10: [[L, 74], [R, 74], [M, 107], [L, 141], [R, 141], [L, 209], [R, 209], [M, 243], [L, 276], [R, 276]],
};

const pip = (suit, x, y, size, flip = false) =>
  `<use href="#naipe-${suit}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}"${flip ? ` transform="rotate(180 ${x} ${y})"` : ''}/>`;

const index = (label, suit) => `
  <text x="${label === '10' ? 24 : 25}" y="46" class="indice"${label === '10' ? ' textLength="36" lengthAdjust="spacingAndGlyphs"' : ''}>${label}</text>
  ${pip(suit, 25, 71, 28)}`;

/** Símbolos compartilhados; inserir uma vez no documento. */
export function cardSymbols() {
  const suits = SUIT_IDS.map((s) => `<symbol id="naipe-${s}" viewBox="0 0 100 100">${SUIT_PATHS[s]}</symbol>`).join('');
  const courts = Object.entries(COURT).map(([k, art]) => `<symbol id="figura-${k}" viewBox="0 0 250 350"><g id="meia-${k}">${art}</g><use href="#meia-${k}" transform="rotate(180 125 175)"/><path d="M35 175h180" stroke="${INK}" stroke-width="2"/></symbol>`).join('');
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    ${suits}${courts}
    <pattern id="trama" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M12 1.500 22.500 12 12 22.500 1.500 12Z" fill="none" stroke="var(--verso-trama)" stroke-width="1.300"/>
      <path d="M12 7l5 5-5 5-5-5Z" fill="var(--verso-trama)"/>
      <path d="M0 0h3L0 3ZM24 0v3l-3-3ZM0 24v-3l3 3ZM24 24h-3l3-3Z" fill="var(--verso-trama)"/>
    </pattern>
    <symbol id="verso" viewBox="0 0 250 350">
      <rect x="1" y="1" width="248" height="348" rx="17" class="verso-borda"/>
      <rect x="11" y="11" width="228" height="328" rx="10" class="verso-fundo"/>
      <g class="verso-trama"><rect x="19" y="19" width="212" height="312" rx="6" fill="url(#trama)"/></g>
      <rect x="19" y="19" width="212" height="312" rx="6" class="verso-filete"/>
      <path d="M125 103 187 175 125 247 63 175Z" class="verso-fundo"/>
      <path d="M125 103 187 175 125 247 63 175ZM125 115 177 175 125 235 73 175Z" class="verso-filete"/>
      <path d="M97 148h20l-1.500 3-4 1L126 187l13-35-5-1-1-3h20l-1 3-5 1-20 52h-5l-21-52-5-1Z" class="verso-letra"/>
    </symbol>
  </defs></svg>`;
}

/**
 * Face de uma carta. `mini` é a versão de índice grande, para cartas pequenas na tela.
 * @param {number} card @param {'classic'|'jumbo'|'mini'} [design]
 */
export function cardFace(card, design = 'classic') {
  const suit = SUIT_IDS[suitOf(card)], label = rankLabel(card), rank = rankOf(card);
  let body;
  if (design === 'mini' || design === 'jumbo') {
    const mini = design === 'mini';
    const size = mini ? 178 : 132;
    body = `<text x="${mini ? 125 : 22}" y="${mini ? 158 : 118}" class="indice" style="font-size:${size}px;text-anchor:${mini ? 'middle' : 'start'}"${label === '10' ? ` textLength="${mini ? 190 : 134}" lengthAdjust="spacingAndGlyphs"` : ''}>${label}</text>`
      + pip(suit, mini ? 125 : 158, mini ? 252 : 246, mini ? 138 : 158) + (mini ? '' : pip(suit, 210, 46, 44));
  } else {
    const corner = index(label, suit);
    if (rank >= 9 && rank <= 11) {
      body = `<rect x="44" y="24" width="162" height="302" rx="3" fill="#fffdf6" stroke="${GOLD}" stroke-width="1.800"/>
        <svg x="44" y="24" width="162" height="302" viewBox="35 28 180 294" preserveAspectRatio="xMidYMid slice"><use href="#figura-${label}" width="250" height="350"/></svg>
        ${pip(suit, 68, 50, 34)}${pip(suit, 182, 300, 34, true)}`;
    } else if (rank === 12) {
      const big = suit === 's' ? 150 : 104;
      body = `${suit === 's' ? '' : `<circle cx="125" cy="175" r="80" fill="none" stroke="${GOLD}" stroke-width="1.600"/><circle cx="125" cy="175" r="74" fill="none" stroke="${GOLD}" stroke-width=".8"/>`}
        ${pip(suit, 125, 175, big)}${suit === 's' ? `<g fill="none" stroke="${GOLD_LIGHT}" stroke-width="2.200"><path d="M125 124c4 14 40 34 40 56 0 9-7 14-14 14-12 0-20-10-26-26-6 16-14 26-26 26-7 0-14-5-14-14 0-22 36-42 40-56Z"/><path d="M125 142v50M113 160c4 4 8 6 12 6s8-2 12-6"/></g>` : ''}`;
    } else {
      body = PIPS[label].map(([x, y]) => pip(suit, x, y, label === '10' || rank === 7 ? 46 : 50, y > 176)).join('');
    }
    body += corner + `<g transform="rotate(180 125 175)">${corner}</g>`;
  }
  return `<svg class="carta-arte naipe-${suit}" viewBox="0 0 250 350" role="img" aria-label="${cardSpoken(card)}"><rect x="1" y="1" width="248" height="348" rx="17" class="carta-papel"/>${body}</svg>`;
}

export const cardBack = () => '<svg class="carta-arte carta-verso" viewBox="0 0 250 350" aria-hidden="true"><use href="#verso"/></svg>';

export const suitIcon = (suit) => `<svg class="naipe-icone naipe-${suit}" viewBox="0 0 100 100" aria-hidden="true"><use href="#naipe-${suit}"/></svg>`;
