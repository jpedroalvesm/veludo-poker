/** Fichas: cada denominação tem cor própria; pilhas são desenhadas em perspectiva. */

/** Do maior para o menor valor. */
export const DENOMINATIONS = [
  { value: 1000000, face: '#e9e4d6', edge: '#b3262e', spot: '#14181a' },
  { value: 250000, face: '#a8c7c2', edge: '#7da39d', spot: '#1b2b2a' },
  { value: 100000, face: '#a63a52', edge: '#7e2a3d', spot: '#f1dba4' },
  { value: 25000, face: '#1d6a86', edge: '#144b60', spot: '#efe8d6' },
  { value: 5000, face: '#bf6230', edge: '#8f4620', spot: '#f5ead2' },
  { value: 1000, face: '#d6ab52', edge: '#a37d33', spot: '#1a1d1c' },
  { value: 500, face: '#5c3a78', edge: '#422857', spot: '#e6d9ee' },
  { value: 100, face: '#23292b', edge: '#101415', spot: '#d9b566' },
  { value: 25, face: '#157355', edge: '#0c4f39', spot: '#eef0e2' },
  { value: 5, face: '#b3303a', edge: '#82212a', spot: '#f6e9df' },
  { value: 1, face: '#e8e3d5', edge: '#b9b3a2', spot: '#3a5f7a' },
];

/** Decompõe um valor em fichas, da maior para a menor. @param {number} amount */
export function breakdown(amount) {
  const out = [];
  for (const d of DENOMINATIONS) {
    const n = Math.floor(amount / d.value);
    if (n) out.push({ ...d, count: n });
    amount -= n * d.value;
  }
  return out;
}

const compactValue = (v) => (v >= 1e6 ? `${v / 1e6}M` : v >= 1000 ? `${v / 1000}K` : `${v}`);

/** Ficha vista de cima. @param {typeof DENOMINATIONS[number]} d */
export function chipTop(d) {
  const spots = Array.from({ length: 6 }, (_, i) => `<path d="M43 2.500h14l-2 13H45Z" fill="${d.spot}" transform="rotate(${i * 60} 50 50)"/>`).join('');
  const label = compactValue(d.value);
  return `<svg class="ficha" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="${d.edge}"/><circle cx="50" cy="50" r="47.500" fill="${d.face}"/>${spots}
    <circle cx="50" cy="50" r="33" fill="${d.edge}"/><circle cx="50" cy="50" r="31" fill="${d.face}"/><circle cx="50" cy="50" r="27.500" fill="none" stroke="${d.spot}" stroke-width="1.200" stroke-dasharray="3 2.500"/>
    <text x="50" y="${label.length > 3 ? 57 : 59}" text-anchor="middle" fill="${d.spot}" class="ficha-valor" style="font-size:${label.length > 3 ? 19 : 25}px">${label}</text></svg>`;
}

const W = 40, RY = 9, H = 6.500;

function column(chips, x, baseY) {
  let out = '';
  chips.forEach((d, i) => {
    const y = baseY - i * H;
    const j = ((i * 7) % 5) - 2; // leve desalinho natural
    const cx = x + W / 2 + j * 0.500;
    const body = `M${cx - W / 2} ${y - H}v${H}a${W / 2} ${RY} 0 0 0 ${W} 0v-${H}Z`;
    out += `<path d="${body}" fill="${d.edge}"/>`;
    const shift = ((i * 13) % 9) - 4;
    for (const s of [-13, -1, 11]) {
      const sx = cx + s + shift * 0.600;
      const dip = RY * Math.sqrt(Math.max(0, 1 - ((sx + 1.500 - cx) / (W / 2)) ** 2));
      out += `<path d="M${sx - 2} ${(y - H + dip + 0.500).toFixed(1)}h6v${H - 1}h-6Z" fill="${d.spot}" opacity=".92"/>`;
    }
    out += `<ellipse cx="${cx}" cy="${y - H}" rx="${W / 2}" ry="${RY}" fill="${d.face}" stroke="${d.edge}" stroke-width=".7"/>`;
    if (i === chips.length - 1) {
      for (let a = 0; a < 6; a++) {
        const t = (a * Math.PI) / 3 + i;
        out += `<ellipse cx="${(cx + Math.cos(t) * 16.500).toFixed(1)}" cy="${(y - H + Math.sin(t) * 7.300).toFixed(1)}" rx="2.800" ry="1.300" fill="${d.spot}"/>`;
      }
      out += `<ellipse cx="${cx}" cy="${y - H}" rx="11.500" ry="5" fill="${d.edge}"/><ellipse cx="${cx}" cy="${y - H}" rx="10" ry="4.200" fill="${d.face}"/>`;
    }
  });
  return out;
}

/**
 * Pilha de fichas que representa um valor. Valores maiores mostram mais fichas e colunas.
 * @param {number} amount @param {number} [maxColumns]
 */
export function chipStack(amount, maxColumns = 3) {
  const groups = breakdown(amount);
  const chips = [];
  for (const g of groups.slice(0, 4)) for (let i = 0; i < Math.min(g.count, 5); i++) chips.push(g);
  const total = Math.min(chips.length, maxColumns * 5);
  const columns = Math.min(maxColumns, Math.ceil(total / 5)) || 1;
  const perColumn = Math.ceil(total / columns);
  const width = columns * (W + 2), height = perColumn * H + RY * 2 + 2;
  let out = '';
  for (let c = columns - 1; c >= 0; c--) out += column(chips.slice(c * perColumn, (c + 1) * perColumn).reverse(), c * (W + 2), height - RY - 1);
  return `<svg class="pilha" viewBox="0 0 ${width} ${height}" style="--colunas:${columns};--altura:${(height / W).toFixed(3)}" aria-hidden="true">${out}</svg>`;
}
